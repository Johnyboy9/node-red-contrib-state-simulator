module.exports = function (RED) {
    function convert(s) {
        switch (s.t) {
            case "num":  return Number(s.v);
            case "bool": return s.v === true || s.v === "true";
            case "json": try { return JSON.parse(s.v); } catch (e) { return s.v; }
            default:     return String(s.v);
        }
    }

    function StateSimulatorNode(config) {
        RED.nodes.createNode(this, config);
        const node = this;

        const states = (config.states || []).map(convert);
        const property = config.property || "payload";
        const interval = Math.max(0.05, Number(config.interval) || 5) * 1000;
        let index = -1;          // -1 = noch nichts gesendet, erster Output = states[0]
        let timer = null;

        function show(text, fill) {
            node.status({ fill: fill || "grey", shape: "dot", text: text });
        }

        function label(v) {
            return typeof v === "object" ? JSON.stringify(v) : String(v);
        }

        function emit(msg) {
            if (!states.length) {
                node.warn("Keine Zustände konfiguriert");
                return;
            }
            msg = msg || {};
            const value = states[index];
            RED.util.setMessageProperty(msg, property, value, true);
            msg.stateIndex = index;
            node.send(msg);
            show(label(value) + " (" + (index + 1) + "/" + states.length + ")" +
                 (timer ? " ⏱" : ""), "green");
        }

        function next(msg) {
            index = (index + 1) % states.length;
            emit(msg);
        }

        function start() {
            stop();
            timer = setInterval(() => next({}), interval);
        }

        function stop() {
            if (timer) { clearInterval(timer); timer = null; }
        }

        function reset() {
            index = -1;
            show("zurückgesetzt");
        }

        node.on("input", function (msg, send, done) {
            const cmd = msg.command;
            if (cmd === "start") {
                start();
                next({});
            } else if (cmd === "stop") {
                stop();
                show(index >= 0 ? label(states[index]) + " (gestoppt)" : "gestoppt");
            } else if (cmd === "reset") {
                stop();
                reset();
            } else if (cmd === "set") {
                // msg.index (0-basiert) oder msg.state (Wert) setzt gezielt einen Zustand
                let i = -1;
                if (typeof msg.index === "number") i = msg.index;
                else if ("state" in msg) i = states.findIndex(s => label(s) === label(msg.state));
                if (i >= 0 && i < states.length) { index = i; emit(msg); }
                else node.warn("set: ungültiger Zustand/Index");
            } else {
                next(msg);   // normaler Fall: jede Nachricht schaltet weiter
            }
            if (done) done();
        });

        node.on("close", stop);

        show("bereit");
        if (config.emitOnStart) setTimeout(() => next({}), 100);
        if (config.autoStart) setTimeout(start, 150);
    }

    RED.nodes.registerType("state-simulator", StateSimulatorNode);
};
