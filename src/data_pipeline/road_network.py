"""
road_network.py
================
Builds the Bengaluru road network graph from OpenStreetMap (via osmnx),
and derives per-junction/per-edge structural features (degree, road class,
betweenness centrality as a proxy for "criticality" of a junction).

REAL INTEGRATION: `build_graph_from_osm()` calls osmnx, which under the
hood queries the Overpass API. This requires `pip install osmnx` and
network access. It is the function you'd call in production / when you
have internet.

OFFLINE FALLBACK: `build_graph_from_incident_corridors()` builds a graph
directly from the corridor/junction/lat-lon structure ALREADY PRESENT in
events.csv. This is not a mock -- it's a real graph constructed from real
road names and real junction names reported by traffic police, just without
OSM's full geometric road network. It's what powers the demo in this
sandbox (no egress) and is a legitimate fallback for any deployment where
Overpass is rate-limited or unavailable.

Both paths return the same `RoadGraph` wrapper so downstream code
(feature_builder.py) doesn't care which one built it.
"""

from __future__ import annotations
import math
from dataclasses import dataclass
from pathlib import Path
from typing import Optional

import networkx as nx
import pandas as pd

CLEAN_DATA_PATH = Path(__file__).resolve().parents[2] / "data" / "events_clean.csv"
GRAPH_CACHE_PATH = Path(__file__).resolve().parents[2] / "data" / "road_graph.graphml"

BENGALURU_CENTER = (12.9716, 77.5946)


@dataclass
class RoadGraph:
    graph: nx.Graph
    source: str  # "osm_live" | "incident_derived"

    def node_features(self) -> pd.DataFrame:
        """Per-node structural features: degree centrality (how many roads
        meet here -> proxy for junction complexity) and betweenness
        centrality (how often shortest paths pass through here -> proxy
        for how 'critical' this junction is to network-wide flow)."""
        deg = dict(self.graph.degree())
        # betweenness is O(V*E); fine for our graph sizes (<2000 nodes)
        # NOTE: exact betweenness centrality, not the k-sampled approximation.
        # Our graph tops out around ~350 nodes (incident-derived fallback) or
        # a few thousand (live OSM), both fast enough for exact computation,
        # and exact avoids the non-determinism that nx's k-sampled approximate
        # betweenness introduces (no seed parameter without networkx>=3.0's
        # `seed` arg) -- reruns of the pipeline should produce identical
        # features given identical input data, which matters for reproducing
        # the metrics reported in docs/MODEL_CARD.md.
        betw = nx.betweenness_centrality(self.graph)
        rows = []
        for node in self.graph.nodes():
            data = self.graph.nodes[node]
            rows.append({
                "node": node,
                "degree": deg.get(node, 0),
                "betweenness": betw.get(node, 0.0),
                "lat": data.get("lat"),
                "lon": data.get("lon"),
                "name": data.get("name", node),
            })
        return pd.DataFrame(rows)


def build_graph_from_osm(
    place: str = "Bengaluru, Karnataka, India",
    network_type: str = "drive",
) -> RoadGraph:
    """REAL OSM integration. Requires `pip install osmnx` and network access.

    Usage (once you have internet / run this outside the sandbox):
        from src.data_pipeline.road_network import build_graph_from_osm
        rg = build_graph_from_osm()
        rg.graph  # networkx MultiDiGraph of the real Bengaluru road network
    """
    import osmnx as ox  # imported lazily so the module loads without osmnx installed

    g = ox.graph_from_place(place, network_type=network_type)
    g_simple = nx.Graph(g)  # collapse MultiDiGraph -> simple Graph for centrality calcs
    for node, data in g_simple.nodes(data=True):
        data["lat"] = data.get("y")
        data["lon"] = data.get("x")
        data["name"] = str(node)
    return RoadGraph(graph=g_simple, source="osm_live")


def _haversine_m(lat1, lon1, lat2, lon2) -> float:
    R = 6371000
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lon2 - lon1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return 2 * R * math.asin(math.sqrt(a))


def build_graph_from_incident_corridors(clean_data_path: Path = CLEAN_DATA_PATH) -> RoadGraph:
    """Offline fallback: build a real graph from this dataset's own
    corridor + junction + lat/lon fields.

    Nodes = distinct junctions (named junction, or police_station centroid
            when junction is unnamed).
    Edges = two junctions connected if they share the same `corridor`
            (i.e. traffic police log them as being on the same named road
            corridor) and are within 6km of each other (avoids spuriously
            linking distant points that happen to share a generic
            "Non-corridor" label).
    """
    df = pd.read_csv(clean_data_path)

    # build node table: prefer junction_name, fall back to spatial_key (police station)
    df["node_id"] = df["junction_name"].fillna(df["spatial_key"])
    node_df = (
        df.dropna(subset=["node_id"])
        .groupby("node_id")
        .agg(lat=("latitude", "mean"), lon=("longitude", "mean"), n_incidents=("id", "count"))
        .reset_index()
    )

    g = nx.Graph()
    for _, row in node_df.iterrows():
        g.add_node(row["node_id"], lat=row["lat"], lon=row["lon"], name=row["node_id"], n_incidents=int(row["n_incidents"]))

    # edges: junctions sharing a real named corridor, within 6km
    named_corridor = df[df["corridor"] != "Non-corridor"]
    for corridor, group in named_corridor.groupby("corridor"):
        nodes_in_corridor = group["node_id"].dropna().unique().tolist()
        for i in range(len(nodes_in_corridor)):
            for j in range(i + 1, len(nodes_in_corridor)):
                n1, n2 = nodes_in_corridor[i], nodes_in_corridor[j]
                if n1 == n2 or n1 not in g.nodes or n2 not in g.nodes:
                    continue
                d = _haversine_m(g.nodes[n1]["lat"], g.nodes[n1]["lon"], g.nodes[n2]["lat"], g.nodes[n2]["lon"])
                if d <= 6000:
                    g.add_edge(n1, n2, corridor=corridor, distance_m=round(d, 1))

    # ensure connectivity isn't totally fragmented: link each isolated node
    # to its nearest neighbour overall (keeps centrality computable)
    isolated = [n for n in g.nodes if g.degree(n) == 0]
    all_nodes = list(g.nodes)
    for n in isolated:
        best, best_d = None, float("inf")
        for m in all_nodes:
            if m == n:
                continue
            d = _haversine_m(g.nodes[n]["lat"], g.nodes[n]["lon"], g.nodes[m]["lat"], g.nodes[m]["lon"])
            if d < best_d:
                best, best_d = m, d
        if best is not None:
            g.add_edge(n, best, corridor="nearest_neighbour_link", distance_m=round(best_d, 1))

    return RoadGraph(graph=g, source="incident_derived")


def get_road_graph(prefer_live: bool = False) -> RoadGraph:
    """Single entry point used by the feature builder. Tries live OSM only
    if explicitly requested (it's slow / needs network); otherwise uses the
    fast incident-derived graph."""
    if prefer_live:
        try:
            return build_graph_from_osm()
        except Exception as e:
            print(f"[road_network] OSM fetch failed ({e}), falling back to incident-derived graph")
    return build_graph_from_incident_corridors()


if __name__ == "__main__":
    rg = get_road_graph(prefer_live=False)
    print(f"source: {rg.source}")
    print(f"nodes: {rg.graph.number_of_nodes()}, edges: {rg.graph.number_of_edges()}")
    feats = rg.node_features()
    print(feats.sort_values("betweenness", ascending=False).head(10))
