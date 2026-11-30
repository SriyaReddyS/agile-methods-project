/* ==================================
   Wildlife Guardian
   In-memory server metrics
   ----------------------------------
   Counts requests and chatbot outcomes since
   the server started, for GET /api/metrics.
   Stores no visitor data: no IPs, headers,
   questions, or answers.
================================== */

const LATENCY_SAMPLES = 200;

function percentile(sorted, p) {
    if (!sorted.length) {
        return null;
    }
    const index = Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1);
    return sorted[Math.max(0, index)];
}

function increment(map, key) {
    map[key] = (map[key] || 0) + 1;
}

function createMetrics(now) {
    const clock = now || Date.now;
    const startedAt = clock();
    const requests = { total: 0, byKind: {}, byStatusClass: {} };
    const chat = { replies: 0, errors: 0, byMode: {}, errorsByCode: {} };
    const chatLatencies = [];

    return {
        startedAt: startedAt,

        // kind: "static" | "chat" | "health" | "metrics"
        recordRequest: function (kind, status, ms) {
            requests.total += 1;
            increment(requests.byKind, kind);
            increment(requests.byStatusClass, Math.floor(status / 100) + "xx");

            if (kind === "chat" && status === 200) {
                chatLatencies.push(ms);
                if (chatLatencies.length > LATENCY_SAMPLES) {
                    chatLatencies.shift();
                }
            }
        },

        recordChatReply: function (mode) {
            chat.replies += 1;
            increment(chat.byMode, mode || "unknown");
        },

        recordChatError: function (code) {
            chat.errors += 1;
            increment(chat.errorsByCode, code || "unknown");
        },

        snapshot: function () {
            const sorted = chatLatencies.slice().sort(function (a, b) { return a - b; });
            return {
                since: new Date(startedAt).toISOString(),
                uptimeSeconds: Math.round((clock() - startedAt) / 1000),
                requests: JSON.parse(JSON.stringify(requests)),
                chat: Object.assign(JSON.parse(JSON.stringify(chat)), {
                    latencyMs: {
                        samples: sorted.length,
                        p50: percentile(sorted, 50),
                        p95: percentile(sorted, 95)
                    }
                })
            };
        }
    };
}

module.exports = { createMetrics, percentile };
