"use client";

import { useEffect, useState } from "react";
import {
  AlertTriangleIcon,
  CheckCircle2Icon,
  CheckIcon,
  Code2Icon,
  CopyIcon,
  CpuIcon,
  ExternalLinkIcon,
  FileCodeIcon,
  PlusIcon,
  RefreshCwIcon,
  ServerIcon,
  ShieldAlertIcon,
  SparklesIcon,
  Trash2Icon,
  WrenchIcon,
  XCircleIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { deleteMCPConfig, getMCPConfig, saveMCPConfig, testMCPServer } from "@/lib/api";

type ServerEntry = {
  name: string;
  url: string;
  headers: Record<string, string>;
};

type TestResult = {
  reachable: boolean;
  server: string;
  tools?: { name: string; description: string }[];
  error?: string;
};

export default function MCPServersContent() {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [servers, setServers] = useState<Record<string, { url: string; headers?: Record<string, string> }>>({});
  const [jsonMode, setJsonMode] = useState(false);
  const [rawJson, setRawJson] = useState("{}");
  const [jsonError, setJsonError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [statusMsg, setStatusMsg] = useState<{ type: "success" | "error" | "info"; text: string } | null>(null);

  // Per-server testing state
  const [testingServer, setTestingServer] = useState<string | null>(null);
  const [testResults, setTestResults] = useState<Record<string, TestResult>>({});

  // New server modal / inline form state
  const [newName, setNewName] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [headerKey, setHeaderKey] = useState("");
  const [headerValue, setHeaderValue] = useState("");
  const [newHeaders, setNewHeaders] = useState<Record<string, string>>({});

  // Fetch initial config
  const fetchConfig = async () => {
    setLoading(true);
    setStatusMsg(null);
    try {
      const res = await getMCPConfig();
      if (res.ok) {
        const data = await res.json();
        const cfg = data.config || data.config_json || {};
        setServers(cfg);
        setRawJson(JSON.stringify(cfg, null, 2));
      } else if (res.status === 404) {
        setServers({});
        setRawJson("{}");
      } else {
        const txt = await res.text();
        setStatusMsg({ type: "error", text: `Failed to load config: ${txt}` });
      }
    } catch (err: any) {
      setStatusMsg({ type: "error", text: `Error loading config: ${err.message || err}` });
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchConfig();
  }, []);

  const syncToJson = (updated: Record<string, any>) => {
    setServers(updated);
    setRawJson(JSON.stringify(updated, null, 2));
    setJsonError(null);
  };

  const handleJsonChange = (val: string) => {
    setRawJson(val);
    try {
      let parsed: any;
      try {
        parsed = JSON.parse(val);
      } catch {
        // Strip trailing commas before closing braces/brackets for a smoother UX
        const sanitized = val.replace(/,\s*([}\]])/g, "$1");
        parsed = JSON.parse(sanitized);
      }

      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        setJsonError("Config must be a JSON object mapping server names to server configurations.");
        return;
      }
      setServers(parsed);
      setJsonError(null);
    } catch (e: any) {
      setJsonError(`Invalid JSON syntax: ${e.message}`);
    }
  };

  const handleFormatJson = () => {
    try {
      const sanitized = rawJson.replace(/,\s*([}\]])/g, "$1");
      const parsed = JSON.parse(sanitized);
      const formatted = JSON.stringify(parsed, null, 2);
      setRawJson(formatted);
      setServers(parsed);
      setJsonError(null);
    } catch (e: any) {
      setJsonError(`Format failed: ${e.message}`);
    }
  };

  const handleKeyDownJson = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Tab") {
      e.preventDefault();
      const target = e.currentTarget;
      const start = target.selectionStart;
      const end = target.selectionEnd;
      const val = target.value;
      const newVal = val.substring(0, start) + "  " + val.substring(end);
      setRawJson(newVal);
      handleJsonChange(newVal);
      setTimeout(() => {
        target.selectionStart = target.selectionEnd = start + 2;
      }, 0);
    }
  };

  const EXAMPLE_JSON = `{
  "exa": {
    "url": "https://mcp.exa.ai/mcp",
    "headers": {
      "x-api-key": "YOUR_EXA_API_KEY"
    }
  },
  "firecrawl": {
    "url": "https://mcp.firecrawl.dev/v1/mcp",
    "headers": {
      "Authorization": "Bearer YOUR_FIRECRAWL_API_KEY"
    }
  }
}`;

  const handleCopyJson = () => {
    navigator.clipboard.writeText(rawJson);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleLoadExample = () => {
    handleJsonChange(EXAMPLE_JSON);
  };

  const handleAddHeader = () => {
    if (!headerKey.trim()) return;
    setNewHeaders((prev) => ({ ...prev, [headerKey.trim()]: headerValue.trim() }));
    setHeaderKey("");
    setHeaderValue("");
  };

  const handleRemoveHeader = (key: string) => {
    setNewHeaders((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
  };

  const handleAddServer = () => {
    const cleanName = newName.trim();
    const cleanUrl = newUrl.trim();

    if (!cleanName) {
      setStatusMsg({ type: "error", text: "Please provide a valid server identifier name." });
      return;
    }
    if (!cleanUrl) {
      setStatusMsg({ type: "error", text: "Please provide a remote HTTP or SSE endpoint URL." });
      return;
    }

    const updated = {
      ...servers,
      [cleanName]: {
        url: cleanUrl,
        headers: { ...newHeaders },
      },
    };

    syncToJson(updated);
    setNewName("");
    setNewUrl("");
    setNewHeaders({});
    setHeaderKey("");
    setHeaderValue("");
    setStatusMsg({ type: "success", text: `Server '${cleanName}' added to configuration draft.` });
  };

  const handleRemoveServer = (name: string) => {
    const copy = { ...servers };
    delete copy[name];
    syncToJson(copy);
    setTestResults((prev) => {
      const rCopy = { ...prev };
      delete rCopy[name];
      return rCopy;
    });
    setStatusMsg({ type: "info", text: `Removed '${name}' from server draft.` });
  };

  const handleTestSingleServer = async (name: string, url: string, headers: Record<string, string> = {}) => {
    setTestingServer(name);
    try {
      const res = await testMCPServer(name, url, headers);
      if (res.ok) {
        const data = await res.json();
        setTestResults((prev) => ({
          ...prev,
          [name]: {
            reachable: true,
            server: name,
            tools: data.tools || [],
          },
        }));
      } else {
        const err = await res.json().catch(() => ({ detail: "Connection failed" }));
        setTestResults((prev) => ({
          ...prev,
          [name]: {
            reachable: false,
            server: name,
            error: err.detail || "Server unreachable",
          },
        }));
      }
    } catch (e: any) {
      setTestResults((prev) => ({
        ...prev,
        [name]: {
          reachable: false,
          server: name,
          error: e.message || "Network test failed",
        },
      }));
    } finally {
      setTestingServer(null);
    }
  };

  const handleSaveAll = async () => {
    if (jsonError) {
      setStatusMsg({ type: "error", text: "Fix JSON errors before saving." });
      return;
    }

    setSaving(true);
    setStatusMsg(null);
    try {
      const res = await saveMCPConfig(servers);
      if (res.ok) {
        const data = await res.json();
        setStatusMsg({
          type: "success",
          text: `Successfully saved! Discovered ${data.tools_discovered || 0} remote tools across ${data.servers?.length || 0} server(s).`,
        });
      } else {
        const err = await res.json().catch(() => ({ detail: "Failed to save configuration." }));
        setStatusMsg({ type: "error", text: `Save failed: ${err.detail || "Unknown error"}` });
      }
    } catch (e: any) {
      setStatusMsg({ type: "error", text: `Failed to save: ${e.message || e}` });
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteAll = async () => {
    if (!confirm("Are you sure you want to clear your remote MCP configuration?")) return;

    setSaving(true);
    try {
      const res = await deleteMCPConfig();
      if (res.ok) {
        setServers({});
        setRawJson("{}");
        setTestResults({});
        setStatusMsg({ type: "info", text: "All remote MCP server configurations deleted." });
      } else {
        const err = await res.json().catch(() => ({ detail: "Delete failed." }));
        setStatusMsg({ type: "error", text: `Delete failed: ${err.detail}` });
      }
    } catch (e: any) {
      setStatusMsg({ type: "error", text: `Delete failed: ${e.message || e}` });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex h-full items-center justify-center text-white/40 text-sm">
        <RefreshCwIcon className="size-5 animate-spin mr-2" /> Loading remote MCP configurations...
      </div>
    );
  }

  const serverNames = Object.keys(servers);

  return (
    <div className="p-8 max-w-4xl mx-auto text-white">
      {/* Page Header */}
      <div className="flex items-center justify-between mb-2">
        <div className="flex items-center gap-3">
          <div className="size-10 rounded-xl bg-blue-600/20 border border-blue-500/30 flex items-center justify-center text-blue-400">
            <CpuIcon className="size-5" />
          </div>
          <div>
            <h1 className="text-2xl font-bold text-white tracking-tight">MCP Servers</h1>
            <p className="text-white/50 text-xs mt-0.5">
              Register remote Model Context Protocol (MCP) servers (HTTP/SSE) for dynamic per-user tool execution.
            </p>
          </div>
        </div>

        {/* View Toggle */}
        <div className="flex items-center bg-white/5 p-1 rounded-lg border border-white/10 text-xs">
          <button
            onClick={() => setJsonMode(false)}
            className={cn("px-3 py-1.5 rounded-md font-medium transition-colors", !jsonMode ? "bg-white/15 text-white" : "text-white/50 hover:text-white")}
          >
            Connected Servers
          </button>
          <button
            onClick={() => setJsonMode(true)}
            className={cn("flex items-center gap-1 px-3 py-1.5 rounded-md font-medium transition-colors", jsonMode ? "bg-white/15 text-white" : "text-white/50 hover:text-white")}
          >
            <Code2Icon className="size-3.5" /> Add Servers
          </button>
        </div>
      </div>

      {/* Security Banner */}
      <div className="my-6 flex items-start gap-3 rounded-xl border border-blue-500/20 bg-blue-500/5 p-4 text-xs text-white/70">
        <ShieldAlertIcon className="size-5 text-blue-400 shrink-0 mt-0.5" />
        <div className="space-y-1">
          <p className="font-semibold text-blue-300">Remote Transport Security Standard</p>
          <p className="text-white/60 leading-relaxed">
            Orphic executes remote MCP tools using secure <strong>HTTP/SSE</strong> transports only. Command-line <code className="text-blue-300 font-mono">stdio</code> (npx/uvx) transports are blocked for security. All server endpoints must be publicly accessible HTTPS/HTTP URLs.
          </p>
        </div>
      </div>

      {/* Status Banner */}
      {statusMsg && (
        <div
          className={cn(
            "mb-6 flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-medium",
            statusMsg.type === "success" && "border-emerald-500/30 bg-emerald-500/10 text-emerald-400",
            statusMsg.type === "error" && "border-red-500/30 bg-red-500/10 text-red-400",
            statusMsg.type === "info" && "border-blue-500/30 bg-blue-500/10 text-blue-300"
          )}
        >
          <span>{statusMsg.text}</span>
          <button onClick={() => setStatusMsg(null)} className="ml-4 opacity-60 hover:opacity-100">
            ✕
          </button>
        </div>
      )}

      {jsonMode ? (
        /* ================= ADD SERVERS (JSON EDITOR MODE) ================= */
        <div className="space-y-3">
          {/* Reference & Requirement Banner */}
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-2 text-xs bg-red-500/10 border border-amber-500/20 rounded-xl px-4 py-3">
            <div className="flex items-start gap-2 text-amber-200/90 font-medium">
              <AlertTriangleIcon className="size-4 text-amber-400 shrink-0 mt-0.5" />
              <div>
                <p>
                  Always specify <code className="font-mono bg-red-500/20 text-red-300 px-1 py-0.5 rounded font-semibold">headers</code> in your MCP config for a seamless connection.
                </p>
                <p className="text-amber-300/70 text-[11px] mt-0.5">
                  Configurations without valid headers will fail to authenticate or connect.
                </p>
              </div>
            </div>
            <a
              href="https://mcpservers.org/remote-mcp-servers"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 text-blue-400 hover:text-blue-300 transition-colors font-medium hover:underline shrink-0 self-start md:self-auto"
            >
              <ExternalLinkIcon className="size-3.5" /> Browse remote MCP servers here
            </a>
          </div>

          {/* Editor Header Toolbar */}
          <div className="flex items-center justify-between bg-white/5 border border-white/10 rounded-t-xl px-4 py-2.5">
            <div className="flex items-center gap-3">
              <span className="text-xs font-semibold text-white/50 uppercase tracking-wider flex items-center gap-1.5">
                <Code2Icon className="size-3.5 text-blue-400" /> mcpServers Config Payload
              </span>
              {!jsonError ? (
                <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 px-2 py-0.5 rounded-full font-medium">
                  <CheckCircle2Icon className="size-3" /> Valid JSON
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-[10px] bg-red-500/10 border border-red-500/30 text-red-400 px-2 py-0.5 rounded-full font-medium truncate max-w-xs" title={jsonError}>
                  <XCircleIcon className="size-3" /> Syntax Error
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleLoadExample}
                className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-blue-600/20 border border-blue-500/30 text-blue-300 hover:bg-blue-600/30 transition-colors"
                title="Insert example configuration with Exa and Firecrawl headers"
              >
                <FileCodeIcon className="size-3 text-blue-400" /> Insert Example
              </button>
              <button
                type="button"
                onClick={handleFormatJson}
                className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-white/10 text-white/80 hover:bg-white/20 hover:text-white transition-colors"
                title="Auto-indent and format JSON (2 spaces)"
              >
                <SparklesIcon className="size-3 text-amber-400" /> Format JSON
              </button>
              <button
                type="button"
                onClick={handleCopyJson}
                className="flex items-center gap-1 text-xs px-2.5 py-1 rounded-md bg-white/10 text-white/80 hover:bg-white/20 hover:text-white transition-colors"
              >
                {copied ? <CheckIcon className="size-3 text-emerald-400" /> : <CopyIcon className="size-3" />}
                {copied ? "Copied" : "Copy"}
              </button>
            </div>
          </div>

          {/* Code Editor Area with Line Numbers Gutter */}
          <div className="relative border border-white/10 border-t-0 rounded-b-xl overflow-hidden bg-[#090d16] flex text-xs font-mono">
            {/* Line Numbers Gutter */}
            <div className="select-none py-4 px-3 text-right text-white/20 border-r border-white/10 bg-[#060910] font-mono text-xs leading-5">
              {Array.from({ length: Math.max(1, rawJson.split("\n").length) }, (_, i) => (
                <div key={i + 1}>{i + 1}</div>
              ))}
            </div>

            {/* Editor Textarea */}
            <textarea
              value={rawJson}
              onChange={(e) => handleJsonChange(e.target.value)}
              onKeyDown={handleKeyDownJson}
              rows={16}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              className="w-full p-4 bg-transparent text-emerald-400 focus:outline-none resize-y leading-5 font-mono selection:bg-blue-500/30 whitespace-pre"
              placeholder={`{\n  "exa": {\n    "url": "https://mcp.exa.ai/mcp",\n    "headers": {\n      "x-api-key": "YOUR_EXA_API_KEY"\n    }\n  },\n  "firecrawl": {\n    "url": "https://mcp.firecrawl.dev/v1/mcp",\n    "headers": {\n      "Authorization": "Bearer YOUR_FIRECRAWL_API_KEY"\n    }\n  }\n}`}
            />
          </div>
          {jsonError && <p className="text-xs text-red-400 mt-1">{jsonError}</p>}

          {/* Raw JSON Actions Toolbar */}
          <div className="pt-4 border-t border-white/10 flex items-center justify-between">
            <button
              type="button"
              onClick={handleDeleteAll}
              disabled={saving || serverNames.length === 0}
              className="text-xs text-red-400/70 hover:text-red-400 hover:bg-red-500/10 px-3 py-2 rounded-lg border border-red-500/20 transition-colors disabled:opacity-30"
            >
              Clear All MCP Config
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={fetchConfig}
                disabled={saving}
                className="text-xs text-white/60 hover:text-white px-3 py-2 rounded-lg border border-white/10 bg-white/5 hover:bg-white/10 transition-colors"
              >
                Reset
              </button>
              <button
                type="button"
                onClick={handleSaveAll}
                disabled={saving || Boolean(jsonError)}
                className="text-xs font-semibold px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white transition-all shadow-lg shadow-emerald-600/20 disabled:opacity-50 flex items-center gap-2"
              >
                {saving ? (
                  <>
                    <RefreshCwIcon className="size-4 animate-spin" /> Saving & Discovering...
                  </>
                ) : (
                  "Save All Changes"
                )}
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* ================= VISUAL MANAGER MODE (READ ONLY) ================= */
        <div className="space-y-6">
          {/* Active Servers List */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-xs font-semibold text-white/40 uppercase tracking-wider">
                Configured Remote Servers ({serverNames.length})
              </h2>
              <span className="text-[11px] text-white/40 italic">
                Read-only view • To add or edit servers, switch to <button onClick={() => setJsonMode(true)} className="text-blue-400 font-semibold hover:underline">Add Servers</button>
              </span>
            </div>

            {serverNames.length === 0 ? (
              <div className="flex flex-col items-center justify-center p-8 bg-white/5 border border-white/10 rounded-2xl text-center">
                <ServerIcon className="size-8 text-white/20 mb-2" />
                <p className="text-sm font-medium text-white/70">No MCP servers registered</p>
                <p className="text-xs text-white/40 mt-1.5 max-w-sm">
                  To register remote MCP endpoints, switch to{" "}
                  <button onClick={() => setJsonMode(true)} className="text-blue-400 font-semibold hover:underline">
                    Add Servers
                  </button>{" "}
                  mode and paste your server specifications.
                </p>
              </div>
            ) : (
              <div className="grid gap-4">
                {serverNames.map((name) => {
                  const s = servers[name];
                  const testRes = testResults[name];
                  const isTesting = testingServer === name;

                  return (
                    <div
                      key={name}
                      className="bg-white/5 border border-white/10 rounded-xl p-4 space-y-3 transition-all hover:border-white/20"
                    >
                      <div className="flex items-start justify-between">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-sm text-white">{name}</span>
                            {testRes?.reachable && (
                              <span className="inline-flex items-center gap-1 text-[10px] bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 px-2 py-0.5 rounded-full font-medium">
                                <CheckCircle2Icon className="size-3" /> Reachable {testRes.tools?.length ? `(${testRes.tools.length} tools)` : ""}
                              </span>
                            )}
                            {testRes?.reachable === false && (
                              <span className="inline-flex items-center gap-1 text-[10px] bg-red-500/10 border border-red-500/30 text-red-400 px-2 py-0.5 rounded-full font-medium">
                                <XCircleIcon className="size-3" /> Unreachable
                              </span>
                            )}
                          </div>
                          <p className="text-xs font-mono text-white/50">{s.url}</p>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleTestSingleServer(name, s.url, s.headers || {})}
                            disabled={isTesting}
                            className="flex items-center gap-1 text-xs px-3 py-1.5 rounded-lg border border-white/15 bg-white/5 text-white/80 hover:bg-white/10 hover:text-white transition-colors disabled:opacity-50"
                          >
                            {isTesting ? (
                              <>
                                <RefreshCwIcon className="size-3 animate-spin" /> Testing...
                              </>
                            ) : (
                              <>
                                <SparklesIcon className="size-3 text-amber-400" /> Test Connection
                              </>
                            )}
                          </button>
                        </div>
                      </div>

                      {/* Header count summary */}
                      {s.headers && Object.keys(s.headers).length > 0 && (
                        <div className="text-[11px] text-white/40 flex items-center gap-2 border-t border-white/5 pt-2">
                          <span>Headers:</span>
                          {Object.keys(s.headers).map((h) => (
                            <span key={h} className="bg-white/10 px-2 py-0.5 rounded font-mono text-[10px] text-white/70">
                              {h}: •••••
                            </span>
                          ))}
                        </div>
                      )}

                      {/* Test Error Display */}
                      {testRes?.error && (
                        <div className="mt-2 text-xs text-red-400 bg-red-500/10 border border-red-500/20 p-2.5 rounded-lg">
                          Connection Error: {testRes.error}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
