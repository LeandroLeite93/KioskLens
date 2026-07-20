import { useEffect, useMemo, useState } from "react";
import { Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useDeviceStore } from "./store";

const responseSamples = [
  { n: "1", ms: 3.2 }, { n: "2", ms: 3.8 }, { n: "3", ms: 2.9 },
  { n: "4", ms: 4.1 }, { n: "5", ms: 3.4 }
];

const tabs = ["Dashboard", "Device Information", "RTC", "EMV Explorer", "Diagnostics", "Command Studio", "Logs", "Reports"];

export default function App() {
  const { device, devices, diagnostics, logs, busy, connect, disconnect, refreshDevices, runDiagnostics, execute } = useDeviceStore();
  const [activeTab, setActiveTab] = useState("Dashboard");
  useEffect(() => { void connect(); const timer = window.setInterval(() => { void refreshDevices(); }, 2000); return () => window.clearInterval(timer); }, [connect, refreshDevices]);

  const health = useMemo(() => {
    if (!diagnostics.length) return { label: "Ainda não executado", className: "muted" };
    if (diagnostics.some((item) => item.status === "failed")) return { label: "Unhealthy", className: "danger" };
    if (diagnostics.some((item) => item.status === "warning")) return { label: "Attention required", className: "warn-pill" };
    return { label: "Healthy", className: "ok" };
  }, [diagnostics]);

  return <div className="app">
    <header>
      <div>
        <span className="eyebrow">ID TECH · EMV DIAGNOSTICS</span>
        <h1>KioskLens <span>Studio</span></h1>
        <p>Diagnóstico, captura e validação da Kiosk IV</p>
      </div>
      <div className="actions">
        <span className={`pill ${device?.connected ? "ok" : "muted"}`}>{device?.connected ? "● Conectada" : "○ Desconectada"}</span>
        {device?.connected && <button onClick={() => void connect()}>Atualizar leitora</button>}
        {device?.connected ? <button onClick={() => void disconnect()}>Desconectar</button> : <button onClick={() => void connect()}>Conectar</button>}
      </div>
    </header>

    <nav className="tabs" aria-label="Módulos do diagnóstico">
      {tabs.map((tab) => <button key={tab} className={tab === activeTab ? "tab active" : "tab"} onClick={() => setActiveTab(tab)}>{tab}</button>)}
    </nav>

    <main>
      <section className="hero">
          <div><span className="eyebrow">DEVICE SOURCE</span><h2>{device ? device.source === "simulated" ? "Simulated Device" : "Physical Kiosk IV" : "Nenhuma leitora detectada"}</h2><p>{device ? device.source === "physical" ? "Modo somente leitura · dados reais da sessão atual" : "Modo demonstração · dados anonimizados" : "Conecte uma leitora ID TECH ao WSL para iniciar o diagnóstico"}</p>{devices.length > 1 && <select className="device-picker" value={Math.max(0, devices.findIndex((item) => item.deviceKey === device?.deviceKey))} onChange={(event) => void connect(Number(event.target.value))}>{devices.map((item, index) => <option value={index} key={item.deviceKey ?? index}>{item.model} · {item.serialNumber ?? "serial não consultado"} · {item.rkiActive ? "RKI" : "sem RKI"}</option>)}</select>}</div>
        <button className="primary" disabled={busy} onClick={() => void runDiagnostics()}>{busy ? "Executando…" : "Executar diagnóstico"}</button>
      </section>

      {activeTab === "Dashboard" && <>
        <div className="grid">
          <article className="card"><h3>Informações principais</h3><dl>
            <dt>Modelo</dt><dd>{device?.model ?? "—"}</dd>
            <dt>Família</dt><dd>{device?.family ?? "—"}</dd>
            <dt>Firmware</dt><dd>{device?.firmware ?? "—"}</dd>
            <dt>Firmware principal</dt><dd>{device?.firmwareMain ?? "—"}</dd>
            <dt>Firmware completo</dt><dd>{device?.firmwareFull ?? "—"}</dd>
              <dt>Serial</dt><dd>{device?.serialNumber ?? "Não retornado pela leitora"}</dd>
            <dt>VID/PID</dt><dd>{device?.vidPid ?? "—"}</dd>
            <dt>Suporte RKI</dt><dd>{device?.rkiSupported ? "SIM (perfil do dispositivo)" : "NÃO confirmado"}</dd>
            <dt>RKI detectado</dt><dd>{device?.rkiActive ? "SIM" : "NÃO confirmado"}</dd>
              <dt>KSN</dt><dd>{device?.ksn ?? "Nenhum KSN retornado"}</dd>
            <dt>Módulos</dt><dd>{device?.modules ?? "Não consultado"}</dd>
            <dt>Produto</dt><dd>{device?.productInfo ?? "Não consultado"}</dd>
          </dl></article>
          <article className="card chart-card"><h3>Tempo de resposta</h3><div className="metric">3.5 <small>ms médio (amostra)</small></div><ResponsiveContainer width="100%" height={150}><LineChart data={responseSamples}><XAxis dataKey="n" hide /><YAxis hide /><Tooltip /><Line type="monotone" dataKey="ms" stroke="#67e8f9" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer></article>
        </div>
        <section className="card"><div className="section-head"><h3>Diagnóstico automático</h3><span className={`pill ${health.className}`}>{health.label}</span></div><div className="diagnostics">{diagnostics.map((item) => <div className="diag" key={item.id}><span className={item.status === "passed" ? "check" : item.status === "skipped" ? "skip" : "warn"}>{item.status === "passed" ? "✓" : item.status === "skipped" ? "–" : "!"}</span><span>{item.name}</span><small>{item.durationMs} ms</small></div>)}</div><button onClick={() => void execute()} disabled={busy}>Consultar firmware e registrar log</button></section>
        <section className="card"><div className="section-head"><h3>Últimos comandos</h3><span>{logs.length} registros</span></div><div className="logs">{logs.length === 0 ? <p className="empty">Nenhum comando capturado nesta sessão.</p> : logs.map((log) => <div className="log" key={`${log.timestamp}-${log.command}`}><code>{log.command}</code><span>{log.commandName}</span><span>{log.durationMs} ms</span><span className={log.status === "success" ? "ok" : "danger"}>{log.status}</span></div>)}</div></section>
      </>}

      {activeTab === "Device Information" && <section className="card"><h3>Informações completas do dispositivo</h3><dl>
        <dt>Modelo</dt><dd>{device?.model ?? "—"}</dd><dt>Família</dt><dd>{device?.family ?? "—"}</dd>
        <dt>VID/PID</dt><dd>{device?.vidPid ?? "—"}</dd><dt>Firmware principal</dt><dd>{device?.firmwareMain ?? "—"}</dd>
          <dt>Firmware completo</dt><dd>{device?.firmwareFull ?? "—"}</dd><dt>Serial</dt><dd>{device?.serialNumber ?? "Não retornado pela leitora"}</dd>
        <dt>Suporte RKI</dt><dd>{device?.rkiSupported ? "SIM (perfil catalogado)" : "Não confirmado"}</dd>
          <dt>RKI detectado</dt><dd>{device?.rkiActive ? "SIM" : "NÃO confirmado"}</dd><dt>KSN</dt><dd>{device?.ksn ?? "Nenhum KSN retornado"}</dd>
      </dl><h3 className="subheading">Módulos</h3><pre className="detail-block">{device?.modules ?? "Aguardando consulta..."}</pre><h3 className="subheading">Informações do produto</h3><pre className="detail-block">{device?.productInfo ?? "Aguardando consulta..."}</pre></section>}
      {activeTab === "Logs" && <section className="card"><h3>Logs da sessão</h3><div className="logs">{logs.length ? logs.map((log) => <div className="log" key={`${log.timestamp}-${log.command}`}><code>{log.command}</code><span>{log.commandName}</span><span>{log.durationMs} ms</span><span className={log.status === "success" ? "ok" : "danger"}>{log.status}</span></div>) : <p>Nenhum comando registrado.</p>}</div></section>}
      {activeTab === "Diagnostics" && <section className="card"><h3>Diagnóstico automático</h3><div className="diagnostics">{diagnostics.map((item) => <div className="diag" key={item.id}><span className={item.status === "passed" ? "check" : item.status === "skipped" ? "skip" : "warn"}>{item.status === "passed" ? "✓" : item.status === "skipped" ? "–" : "!"}</span><span>{item.name}</span><small>{item.message}</small></div>)}</div><button onClick={() => void runDiagnostics()} disabled={busy}>Executar novamente</button></section>}
      {!["Dashboard", "Device Information", "Logs", "Diagnostics"].includes(activeTab) && <section className="card placeholder"><h3>{activeTab}</h3><p>Este módulo está preparado na arquitetura do Studio e será alimentado pelas capturas reais anonimizadas.</p><button onClick={() => setActiveTab("Dashboard")}>Voltar ao dashboard</button></section>}
    </main>
    <footer>KioskLens Studio · projeto independente de diagnóstico e pesquisa · sem vínculo com a ID TECH</footer>
  </div>;
}
