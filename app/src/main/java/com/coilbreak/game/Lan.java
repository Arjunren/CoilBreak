package com.coilbreak.game;

import java.io.*;
import java.net.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import java.util.concurrent.atomic.AtomicBoolean;

/** TCP game messages and UDP room discovery. Each call to open starts a fresh session. */
public final class Lan {
    public static final int GAME_PORT = 43821;
    public static final int DISCOVERY_PORT = 43822;
    private static final int LIMIT = 65536;
    private static final String QUERY = "COILBREAK1?";
    private static final String REPLY = "COILBREAK1!";
    private final Events events;
    private volatile Session active;

    public interface Events { void emit(String event, String id, String data); }

    public Lan(Events events) { this.events = events; }

    public synchronized void close() {
        Session old = active;
        active = null;
        if (old != null) old.close();
    }

    private synchronized Session open() {
        close();
        active = new Session();
        return active;
    }

    public void host() {
        Session session = open();
        thread(() -> {
            try (ServerSocket listener = new ServerSocket()) {
                synchronized (session) {
                    if (session.closed) return;
                    session.listener = listener;
                }
                listener.setReuseAddress(true);
                listener.bind(new InetSocketAddress(GAME_PORT));
                thread(() -> advertise(session));
                emit(session, "host", "", localAddresses());
                int sequence = 0;
                while (!session.closed) {
                    Socket socket = listener.accept();
                    if (session.peers.size() >= 6) {
                        socket.close();
                        continue;
                    }
                    startPeer(session, "p" + (++sequence), socket);
                }
            } catch (IOException error) {
                emit(session, "error", "", "Could not open the room. " + error.getMessage());
            }
        });
    }

    public void join(String host) {
        Session session = open();
        thread(() -> {
            try {
                String address = host.trim();
                if (!address.matches("[0-9a-fA-F:.%]{3,64}"))
                    throw new IOException("Enter the host's numeric IP address.");
                Socket socket = new Socket();
                synchronized (session) {
                    if (session.closed) { socket.close(); return; }
                    session.connecting = socket;
                }
                socket.connect(new InetSocketAddress(address, GAME_PORT), 4200);
                startPeer(session, "host", socket);
            } catch (IOException | IllegalArgumentException error) {
                emit(session, "error", "", "Could not join the room. " + error.getMessage());
            }
        });
    }

    public void discover() {
        Session session = open();
        thread(() -> {
            try (DatagramSocket socket = new DatagramSocket()) {
                synchronized (session) {
                    if (session.closed) return;
                    session.discovery = socket;
                }
                socket.setBroadcast(true);
                socket.setSoTimeout(400);
                byte[] query = QUERY.getBytes(StandardCharsets.UTF_8);
                Set<String> found = new HashSet<>();
                Set<InetAddress> destinations = new HashSet<>();
                destinations.add(InetAddress.getByName("255.255.255.255"));
                for (NetworkInterface nic : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                    if (!nic.isUp() || nic.isLoopback()) continue;
                    for (InterfaceAddress address : nic.getInterfaceAddresses()) {
                        if (address.getBroadcast() != null) destinations.add(address.getBroadcast());
                    }
                }
                long until = System.nanoTime() + TimeUnit.SECONDS.toNanos(3);
                while (!session.closed && System.nanoTime() < until) {
                    for (InetAddress destination : destinations) {
                        try { socket.send(new DatagramPacket(query, query.length, destination, DISCOVERY_PORT)); }
                        catch (IOException ignored) { /* Other interfaces may work. */ }
                    }
                    long window = System.nanoTime() + TimeUnit.MILLISECONDS.toNanos(480);
                    while (!session.closed && System.nanoTime() < window) {
                        DatagramPacket packet = new DatagramPacket(new byte[128], 128);
                        try { socket.receive(packet); } catch (SocketTimeoutException timeout) { break; }
                        String address = packet.getAddress().getHostAddress();
                        String body = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8);
                        if (body.startsWith(REPLY) && found.add(address))
                            emit(session, "room", address, body.substring(REPLY.length()));
                    }
                }
                emit(session, "scanDone", "", "");
            } catch (IOException error) {
                emit(session, "scanDone", "", "Discovery unavailable. Enter the host IP to join.");
            }
        });
    }

    private void advertise(Session session) {
        try (DatagramSocket socket = new DatagramSocket(null)) {
            synchronized (session) {
                if (session.closed) return;
                session.discovery = socket;
            }
            socket.setReuseAddress(true);
            socket.bind(new InetSocketAddress(DISCOVERY_PORT));
            byte[] response = (REPLY + "Coilbreak " + Integer.toHexString((int) (System.nanoTime() & 65535)).toUpperCase(Locale.ROOT))
                .getBytes(StandardCharsets.UTF_8);
            while (!session.closed) {
                DatagramPacket packet = new DatagramPacket(new byte[128], 128);
                socket.receive(packet);
                String request = new String(packet.getData(), 0, packet.getLength(), StandardCharsets.UTF_8);
                if (QUERY.equals(request))
                    socket.send(new DatagramPacket(response, response.length, packet.getSocketAddress()));
            }
        } catch (IOException ignored) { /* Direct joining remains available. */ }
    }

    public void send(String id, String json) {
        Session session = active;
        if (session == null) return;
        byte[] bytes = json.getBytes(StandardCharsets.UTF_8);
        if (bytes.length == 0 || bytes.length > LIMIT) return;
        if ("*".equals(id)) {
            for (Peer peer : session.peers.values()) peer.offer(bytes);
        } else {
            Peer peer = session.peers.get(id);
            if (peer != null) peer.offer(bytes);
        }
    }

    public void disconnect(String id) {
        Session session = active;
        if (session == null) return;
        Peer peer = session.peers.get(id);
        if (peer != null) peer.close();
    }

    private void startPeer(Session session, String id, Socket socket) throws IOException {
        Peer peer;
        try { peer = new Peer(socket); }
        catch (IOException error) { socket.close(); throw error; }
        synchronized (session) {
            if (session.closed) { peer.close(); return; }
            session.peers.put(id, peer);
        }
        thread(peer::write);
        emit(session, "connected", id, "");
        thread(() -> {
            try {
                DataInputStream input = new DataInputStream(new BufferedInputStream(socket.getInputStream()));
                while (!session.closed) {
                    int length = input.readInt();
                    if (length < 0 || length > LIMIT) break;
                    if (length == 0) continue;
                    byte[] bytes = new byte[length];
                    input.readFully(bytes);
                    emit(session, "message", id, new String(bytes, StandardCharsets.UTF_8));
                }
            } catch (IOException ignored) {
                // EOF and heartbeat timeout both signal a departure.
            } finally {
                peer.close();
                session.peers.remove(id);
                emit(session, "disconnected", id, "");
            }
        });
    }

    private synchronized void emit(Session session, String event, String id, String data) {
        if (active == session && !session.closed) events.emit(event, id, data);
    }

    private static void thread(Runnable job) {
        Thread thread = new Thread(job, "Coilbreak LAN");
        thread.setDaemon(true);
        thread.start();
    }

    private static String localAddresses() {
        List<String> addresses = new ArrayList<>();
        try {
            for (NetworkInterface nic : Collections.list(NetworkInterface.getNetworkInterfaces())) {
                if (!nic.isUp() || nic.isLoopback()) continue;
                for (InetAddress ip : Collections.list(nic.getInetAddresses())) {
                    if (ip instanceof Inet4Address && !ip.isLinkLocalAddress()) addresses.add(ip.getHostAddress());
                }
            }
        } catch (SocketException ignored) { }
        return String.join(" / ", addresses);
    }

    private static final class Session {
        volatile boolean closed;
        ServerSocket listener;
        DatagramSocket discovery;
        Socket connecting;
        final Map<String, Peer> peers = new ConcurrentHashMap<>();

        synchronized void close() {
            closed = true;
            try { if (listener != null) listener.close(); } catch (IOException ignored) { }
            if (discovery != null) discovery.close();
            try { if (connecting != null) connecting.close(); } catch (IOException ignored) { }
            for (Peer peer : peers.values()) peer.close();
            peers.clear();
        }
    }

    private static final class Peer {
        final Socket socket;
        final BlockingQueue<byte[]> output = new ArrayBlockingQueue<>(128);
        final AtomicBoolean closed = new AtomicBoolean();
        final byte[] heartbeat = new byte[0];

        Peer(Socket socket) throws IOException {
            this.socket = socket;
            socket.setTcpNoDelay(true);
            socket.setSoTimeout(7500);
        }
        void offer(byte[] bytes) {
            if (!closed.get() && !output.offer(bytes)) close();
        }
        void write() {
            try {
                DataOutputStream stream = new DataOutputStream(new BufferedOutputStream(socket.getOutputStream()));
                while (!closed.get()) {
                    byte[] bytes = output.poll(1, TimeUnit.SECONDS);
                    if (bytes == null) bytes = heartbeat;
                    stream.writeInt(bytes.length);
                    stream.write(bytes);
                    stream.flush();
                }
            } catch (IOException | InterruptedException ignored) { }
            finally { close(); }
        }
        void close() {
            if (!closed.compareAndSet(false, true)) return;
            output.clear();
            output.offer(heartbeat);
            try { socket.close(); } catch (IOException ignored) { }
        }
    }
}
