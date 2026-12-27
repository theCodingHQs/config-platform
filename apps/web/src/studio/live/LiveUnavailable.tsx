/** Studio → Live on a host without a server that keeps running (Vercel): says why it's off */
export function LiveUnavailable() {
  return (
    <section>
      <h1>Live data</h1>
      <p>Live data from machines isn't available on this deployment.</p>
      <p>
        Live connections (OPC UA, Modbus, MQTT, WebSocket and HTTP), live rules and edge agents need a server that keeps running, and
        this copy of the app runs on a serverless host. Everything else works as usual. To use live data, run the app with Docker.
      </p>
    </section>
  );
}
