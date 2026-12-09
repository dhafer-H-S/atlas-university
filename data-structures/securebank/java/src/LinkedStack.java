/** LIFO stack on a singly linked list. push and pop are O(1). */
public class LinkedStack<T> {
    private static class Node<T> {
        T value;
        Node<T> next;
        Node(T value, Node<T> next) { this.value = value; this.next = next; }
    }

    private Node<T> top = null;
    private int size = 0;

    public boolean isEmpty() { return top == null; }
    public int size() { return size; }

    public void push(T x) {
        top = new Node<>(x, top);   // new node points at the old top
        size++;
    }

    public T pop() {
        if (top == null) return null;
        T x = top.value;
        top = top.next;
        size--;
        return x;
    }

    public T peek() { return top == null ? null : top.value; }
}
