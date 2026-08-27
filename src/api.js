const json = (r) => r.json();
const post = (url, body) =>
  fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).then(json);

export const api = {
  info: () => fetch("/api/info").then(json),
  provision: (state) => post("/api/provision", { state }),
  balances: (state) => post("/api/balances", state),
  ask: (state, prompt, asset) => post("/api/ask", { state, prompt, asset }),
};
