function load() {
  return JSON.parse(localStorage.getItem("bookings") || "[]");
}
function setStatus(id, status) {
  const bookings = load();
  const b = bookings.find(x => x.id === id);
  if (b) b.status = status;
  localStorage.setItem("bookings", JSON.stringify(bookings));
  render();
}
function render() {
  const box = document.getElementById("requests");
  const bookings = load();
  if (!bookings.length) { box.textContent = "No requests yet."; return; }
  box.innerHTML = "";
  bookings.forEach(b => {
    const div = document.createElement("div");
    div.className = "booking";
    div.innerHTML = `<b>${b.clinicName}</b><br>${b.clientName} · ${b.date}<br>Status: <b>${b.status}</b>`;
    if (b.status === "pending") {
      const row = document.createElement("div");
      row.className = "row";
      const yes = document.createElement("button");
      yes.textContent = "Accept";
      yes.onclick = () => setStatus(b.id, "accepted");
      const no = document.createElement("button");
      no.textContent = "Reject";
      no.style.background = "#c62828";
      no.onclick = () => setStatus(b.id, "rejected");
      row.append(yes, no);
      div.appendChild(row);
    }
    box.appendChild(div);
  });
}
render();
setInterval(render, 3000);