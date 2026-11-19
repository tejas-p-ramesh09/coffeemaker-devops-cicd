const http = require("node:http");

http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(503, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ status: "unhealthy" }));
    return;
  }

  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({ message: "fault-test image" }));
}).listen(3000, "0.0.0.0");
