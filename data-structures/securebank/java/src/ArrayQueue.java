/** FIFO queue on a circular array. enqueue and dequeue are O(1) amortized. */
public class ArrayQueue<T> {
    private Object[] items;
    private int front = 0;   // index of the oldest element
    private int size = 0;

    public ArrayQueue(int capacity) { items = new Object[capacity]; }

    public boolean isEmpty() { return size == 0; }
    public int size() { return size; }

    public void enqueue(T x) {
        if (size == items.length) grow();  // full: double it
        int rear = (front + size) % items.length;  // wraps
        items[rear] = x;
        size++;
    }

    @SuppressWarnings("unchecked")
    public T dequeue() {
        if (size == 0) return null;
        T x = (T) items[front];
        items[front] = null;                    // free the slot
        front = (front + 1) % items.length;
        size--;
        return x;
    }

    @SuppressWarnings("unchecked")
    public T peek() { return size == 0 ? null : (T) items[front]; }

    private void grow() {
        Object[] bigger = new Object[items.length * 2];
        for (int i = 0; i < size; i++)
            bigger[i] = items[(front + i) % items.length];
        items = bigger;
        front = 0;
    }
}
