/** Undirected graph. Adjacency lists live in a hash table:
 *  vertex name -> linked list of neighbours. */
public class Graph {
    private static class Edge {
        final String to;
        final Edge next;
        Edge(String to, Edge next) { this.to = to; this.next = next; }
    }
    private static class AdjList { Edge head; int degree; }

    private final HashTable<AdjList> adj = new HashTable<>(16);

    private AdjList vertex(String v) {
        AdjList list = adj.get(v);
        if (list == null) { list = new AdjList(); adj.put(v, list); }
        return list;
    }

    public boolean hasEdge(String u, String v) {
        AdjList list = adj.get(u);
        for (Edge e = list == null ? null : list.head; e != null; e = e.next)
            if (e.to.equals(v)) return true;
        return false;
    }

    public void addEdge(String u, String v) {
        if (u.equals(v) || hasEdge(u, v)) return;   // no loops, no duplicates
        AdjList a = vertex(u), b = vertex(v);
        a.head = new Edge(v, a.head); a.degree++;
        b.head = new Edge(u, b.head); b.degree++;
    }

    public int degree(String v) {
        AdjList list = adj.get(v);
        return list == null ? 0 : list.degree;
    }

    /** Every vertex reachable from start, nearest first. O(V + E). */
    public ArrayQueue<String> bfs(String start) {
        ArrayQueue<String> order = new ArrayQueue<>(16);
        if (adj.get(start) == null) return order;
        HashTable<Boolean> seen = new HashTable<>(16);
        ArrayQueue<String> queue = new ArrayQueue<>(16);
        seen.put(start, true);
        queue.enqueue(start);
        while (!queue.isEmpty()) {
            String v = queue.dequeue();
            order.enqueue(v);
            for (Edge e = adj.get(v).head; e != null; e = e.next) {
                if (seen.get(e.to) == null) {      // first visit
                    seen.put(e.to, true);
                    queue.enqueue(e.to);
                }
            }
        }
        return order;
    }
}
