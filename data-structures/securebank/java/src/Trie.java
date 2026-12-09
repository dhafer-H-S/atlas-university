/** Trie over a fixed alphabet. Stores blocked IP ranges ("203.0.113.")
 *  or attack patterns ("union select"). */
public class Trie {
    private static class Node {
        final Node[] next;
        String label;                  // non-null: a stored word ends here
        Node(int k) { next = new Node[k]; }
    }

    private final int[] index = new int[128]; // char -> child slot, or -1
    private final int k;
    private final Node root;

    public Trie(String alphabet) {
        k = alphabet.length();
        for (int c = 0; c < 128; c++) index[c] = -1;
        for (int i = 0; i < k; i++) index[alphabet.charAt(i)] = i;
        root = new Node(k);
    }

    private int slot(char ch) { return ch < 128 ? index[ch] : -1; }

    public void insert(String word, String label) {
        Node n = root;
        for (int i = 0; i < word.length(); i++) {
            int c = slot(word.charAt(i));
            if (c < 0) throw new IllegalArgumentException("bad char");
            if (n.next[c] == null) n.next[c] = new Node(k);
            n = n.next[c];
        }
        n.label = label;
    }

    /** Label of the first stored word starting at text[from], or null. */
    public String matchAt(String text, int from) {
        Node n = root;
        for (int i = from; i < text.length(); i++) {
            int c = slot(text.charAt(i));
            if (c < 0) return null;            // char not in alphabet
            n = n.next[c];
            if (n == null) return null;        // path ends: no match
            if (n.label != null) return n.label; // a stored word ends here
        }
        return null;
    }

    /** Tries every start position: O(n * m). */
    public String findIn(String text) {
        for (int s = 0; s < text.length(); s++) {
            String hit = matchAt(text, s);
            if (hit != null) return hit;
        }
        return null;
    }
}
