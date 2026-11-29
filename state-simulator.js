module.exports = function (RED) {
    const DEFAULT_STATES = "open\nclosed";

    // Wandelt den Text (ein Zustand pro Zeile) in echte Werte um
    function parseStates(text, type) {
        const lines = String(text == null ? "" : text)
            .split(/\r?\n/)
            .map(s => s.trim())
            .filter(s => s.length > 0);
        return lines.map(line => {
            switch (type) {
                case "num": {
                    const n = Number(line);
                    if (Number.isNaN(n)) throw new Error('"' + line + '" ist keine Zahl');
                    return n;
                }
                case "bool": {
                    const l = line.toLowerCase();
                    if (l === "true") return true;
                    if (l === "false") return false;
                    throw new Error('"' + line + '" ist weder true noch false');
                }
                case "json":
                    try { return JSON.parse(line); }
                    catch (e) { throw new Error('"' + line + '" ist kein gültiges JSON'); }
                default:
                    return line;
            }
        });
    }

    function label(v) {
        return typeof v === "object" ? JSON.stringify(v) : String(v);
    }

    function StateSimulatorNode(config) {
        RED.nodes.createNode(this, config);
        const node = this;

        const property = String(config.property || "payload").trim().replace(/^msg\./, "") || "payload";
        const intervalMs = Math.max(50, (Number(config.interval) || 5) * 1000);

        let statesText = config.states;
        let stateType = config.stateType || "str";
        if (typeof statesText !== "string" || !statesText.trim()) {
            // Alte oder leere Konfiguration (z. B. aus Version 1.0.0)
            node.warn("Keine gültige Zustandsliste gespeichert – verwende open/closed. " +
                      "Bitte den Node einmal öffnen, prüfen und neu deployen.");
            statesText = DEFAULT_STATES;
            stateType = "str";
        }

        let states;
        try {
            states = parseStates(statesText, stateType);
        } catch (e) {
            node.status({ fill: "red", shape: "ring", text: "Konfigurationsfehler" });
            node.error("Ungültige Zustandsliste: " + e.message);
            return;
        }
        if (!states.length) {
            node.status({ fill: "red", shape: "ring", text: "keine Zustände" });
            node.error("Keine Zustände konfiguriert");
            return;
        }

        let index = -1;      // -1 = noch nichts gesendet, erster Output = states[0]
        let timer = null;

        function show() {
            if (index < 0) {
                node.status({ fill: "grey", shape: "dot", text: "bereit" + (timer ? " ⏱" : "") });
            } else {
                node.status({
                    fill: "green", shape: "dot",
                    text: label(states[index]) + " (" + (index + 1) + "/" + states.length + ")" + (timer ? " ⏱" : "")
                });
            }
        }

        function next(msg) {
            index = (index + 1) % states.length;
            const value = states[index];
            msg = msg || {};
            RED.util.setMessageProperty(
                msg, property,
                (value !== null && typeof value === "object") ? JSON.parse(JSON.stringify(value)) : value,
                true
            );
            msg.stateIndex = index;
            node.send(msg);
            show();
        }

        // Knopf im Editor bzw. node.receive() lösen den nächsten Zustand aus
        node.on("input", function (msg, send, done) {
            next(msg);
            if (done) done();
        });

        node.on("close", function () {
            if (timer) { clearInterval(timer); timer = null; }
        });

        show();
        if (config.autoStart) {
            timer = setInterval(function () { next({}); }, intervalMs);
            show();
        }
        if (config.emitOnStart) {
            setTimeout(function () { next({}); }, 100);
        }
    }

    RED.nodes.registerType("state-simulator", StateSimulatorNode);

    // Endpunkt für den Knopf am Node
    RED.httpAdmin.post(
        "/state-simulator/:id",
        RED.auth.needsPermission("state-simulator.write"),
        function (req, res) {
            const node = RED.nodes.getNode(req.params.id);
            if (node != null) {
                try {
                    node.receive();
                    res.sendStatus(202);
                } catch (err) {
                    res.sendStatus(500);
                    node.error("Knopf fehlgeschlagen: " + err.toString());
                }
            } else {
                res.sendStatus(404);
            }
        }
    );
};
