// @vitest-environment node
import { describe, expect, it } from "vitest";
import { apiRootProblem, httpConnectSources, parseHttpHosts } from "./api-root";

describe("API root at startup", () => {
  it("accepts an absolute HTTPS root, or HTTP for an explicitly allowed host", () => {
    expect(apiRootProblem("https://api.example.edu/api/v1", { simulator: false, httpHosts: [] })).toBeNull();
    expect(apiRootProblem("http://10.0.0.5:8080/api/v1", { simulator: false, httpHosts: ["10.0.0.5:8080"] })).toBeNull();
    expect(apiRootProblem("http://test-server/api/v1", { simulator: false, httpHosts: ["test-server:80"] })).toBeNull();
  });

  it.each([
    ["", /VITE_API_BASE_URL is not set/],
    ["   ", /VITE_API_BASE_URL is not set/],
    ["/api/v1", /relative.*"\/api\/v1".*absolute HTTPS/],
  ])("reports a missing or relative root %j clearly when the simulator is off", (root, message) => {
    expect(apiRootProblem(root, { simulator: false, httpHosts: [] })).toMatch(message);
  });

  it("keeps a relative root working for the exam window while the simulator is on", () => {
    expect(apiRootProblem("/api/v1", { simulator: true, httpHosts: [] })).toBeNull();
  });

  it("names the allowlist setting when HTTP is used for a host that is not on it", () => {
    const message = apiRootProblem("http://10.0.0.5:8080/api/v1", { simulator: false, httpHosts: [] });
    expect(message).toMatch(/HTTP.*10\.0\.0\.5:8080.*VITE_DEV_HTTP_API_HOSTS/);
    expect(apiRootProblem("http://10.0.0.5:8080/api/v1", { simulator: true, httpHosts: [] })).toMatch(/VITE_DEV_HTTP_API_HOSTS/);
  });

  it("reports credentials, a query or an unsupported scheme in the root", () => {
    for (const root of ["https://u:p@api.example.edu/", "https://api.example.edu/?x=1", "https://api.example.edu/#x", "ftp://api.example.edu/"]) {
      expect(apiRootProblem(root, { simulator: false, httpHosts: [] })).toMatch(/VITE_API_BASE_URL/);
    }
  });
});

describe("HTTP allowlist setting", () => {
  it("reads comma or space separated hosts, case-insensitively, ignoring blanks", () => {
    expect(parseHttpHosts(" 10.0.0.5:8080, Test-Server.LOCAL ,,")).toEqual(["10.0.0.5:8080", "test-server.local"]);
    expect(parseHttpHosts(undefined)).toEqual([]);
    expect(parseHttpHosts("")).toEqual([]);
  });
  it("drops entries that are not a bare host or host:port", () => {
    expect(parseHttpHosts("http://a.test, a.test/path, *.test, b.test")).toEqual(["b.test"]);
  });
});

describe("exam window connection sources for the HTTP allowlist", () => {
  it("allows exactly the listed host and port, or any port for a bare host", () => {
    expect(httpConnectSources(["10.0.0.5:8080", "test-server", "[::1]:9000"])).toEqual(["http://10.0.0.5:8080", "http://test-server:*", "http://[::1]:9000"]);
    expect(httpConnectSources([])).toEqual([]);
  });
});
