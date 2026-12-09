/** String-keyed hash table with separate chaining.
 *  The bucket array doubles when the load factor passes 0.75. */
public class HashTable<V> {
    private static class Entry<V> {
        final String key;
        V value;
        Entry<V> next;
        Entry(String k, V v, Entry<V> n) { key = k; value = v; next = n; }
    }

    private Entry<V>[] buckets;
    private int size = 0;

    @SuppressWarnings({"unchecked", "rawtypes"})
    public HashTable(int capacity) {
        buckets = (Entry<V>[]) new Entry[capacity];
    }

    public int size() { return size; }

    // Polynomial rolling hash, the same formula as String.hashCode()
    private int hash(String key) {
        int h = 0;
        for (int i = 0; i < key.length(); i++)
            h = 31 * h + key.charAt(i);
        return (h & 0x7fffffff) % buckets.length;  // drop the sign bit
    }

    public void put(String key, V value) {
        int i = hash(key);
        for (Entry<V> e = buckets[i]; e != null; e = e.next)
            if (e.key.equals(key)) { e.value = value; return; } // update
        buckets[i] = new Entry<>(key, value, buckets[i]); // add at head
        size++;
        if (size > 0.75 * buckets.length) resize();
    }

    public V get(String key) {
        for (Entry<V> e = buckets[hash(key)]; e != null; e = e.next)
            if (e.key.equals(key)) return e.value;
        return null;
    }

    @SuppressWarnings({"unchecked", "rawtypes"})
    private void resize() {
        Entry<V>[] old = buckets;
        buckets = (Entry<V>[]) new Entry[old.length * 2];
        size = 0;
        for (Entry<V> head : old)
            for (Entry<V> e = head; e != null; e = e.next)
                put(e.key, e.value);       // re-hash into the bigger array
    }

    /** All keys, bucket by bucket. */
    public String[] keys() {
        String[] out = new String[size];
        int k = 0;
        for (Entry<V> head : buckets)
            for (Entry<V> e = head; e != null; e = e.next) out[k++] = e.key;
        return out;
    }
}
