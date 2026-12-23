/**
 * SAMACK 697 — GERADOR DE CRACHÁS ASSAÍ ATACADISTA PRO
 * Versão Web Corporativa Multi-Dispositivo (Desktop, Tablet & Mobile Responsive)
 * Monitoramento Supabase em Tempo Real + Trava Remota (Kill-Switch) + Detecção de Dispositivo
 * URL Oficial: https://rgis-samack.github.io/assai/
 * Autor: Samack 697 | Cliente: Assaí Atacadista
 */

const SUPABASE_URL = "https://euvhtrwbyxjezbwwwbxb.supabase.co";
const SUPABASE_KEY = "sb_publishable_C_hnCysx4ulNklCJv0UO9g_YFGMgyBv";

const supabaseClient = window["supabase"] 
    ? window['supabase']['createClient'](SUPABASE_URL, SUPABASE_KEY) 
    : null;

let rawItems = [];
let currentPdfBlobUrl = null;
let isAssaiBlocked = false;
let lastBlockMessage = "";
let initialTelemetriaEnviada = false;
let currentLoja = "—";
let currentFilename = "";
let realtimeChannel = null;

document.addEventListener("DOMContentLoaded", () => {
    inicializarResponsividadeDispositivo();
    configurarDragAndDrop();
    configurarEventos();
    ativarProtecaoAntiCopia();
    verificarAcessoSupabase(true);
    configurarSupabaseRealtime();

    // Heartbeat em tempo real a cada 10s como redundância ativa ao Realtime
    setInterval(() => {
        if (!isAssaiBlocked) {
            verificarAcessoSupabase(false);
        }
    }, 10000);
});

/**
 * Detecção Avançada de Dispositivo (Mobile / Tablet / Desktop)
 * e adaptação dinâmica de layout
 */
function obterInfoDispositivo() {
    const ua = navigator.userAgent || "";
    let osName = "Web";
    if (/Windows/i.test(ua)) osName = "Windows";
    else if (/Android/i.test(ua)) osName = "Android";
    else if (/iPhone|iPad|iPod/i.test(ua)) osName = "iOS";
    else if (/Mac OS/i.test(ua)) osName = "MacOS";
    else if (/Linux/i.test(ua)) osName = "Linux";

    const isTouch = ('ontouchstart' in window) || (navigator.maxTouchPoints > 0);
    const screenW = window.screen.width;
    const screenH = window.screen.height;
    const viewW = window.innerWidth;

    let deviceType = "Desktop";
    if (/Mobi|Android|iPhone/i.test(ua) || (isTouch && viewW < 768)) {
        deviceType = "Mobile";
    } else if (/iPad|Tablet/i.test(ua) || (isTouch && viewW >= 768 && viewW <= 1024)) {
        deviceType = "Tablet";
    }

    return {
        osName,
        deviceType,
        isTouch,
        resolution: `${screenW}x${screenH}`,
        viewport: `${viewW}x${window.innerHeight}`,
        userAgent: ua
    };
}

function inicializarResponsividadeDispositivo() {
    const dev = obterInfoDispositivo();
    
    // Adiciona classes no body para estilização condicional
    document.body.classList.remove("is-mobile", "is-tablet", "is-desktop");
    if (dev.deviceType === "Mobile") {
        document.body.classList.add("is-mobile");
    } else if (dev.deviceType === "Tablet") {
        document.body.classList.add("is-tablet");
    } else {
        document.body.classList.add("is-desktop");
    }

    // Listener para redimensionamento de tela em tempo real
    window.addEventListener("resize", () => {
        const currentDev = obterInfoDispositivo();
        if (currentDev.deviceType === "Mobile") {
            document.body.classList.add("is-mobile");
            document.body.classList.remove("is-desktop", "is-tablet");
        } else {
            document.body.classList.remove("is-mobile");
            if (currentDev.deviceType === "Tablet") {
                document.body.classList.add("is-tablet");
                document.body.classList.remove("is-desktop");
            } else {
                document.body.classList.add("is-desktop");
                document.body.classList.remove("is-tablet");
            }
        }
    });
}

function ativarProtecaoAntiCopia() {
    document.addEventListener("contextmenu", e => e.preventDefault());
    document.addEventListener("keydown", e => {
        if (
            e.key === "F12" ||
            (e.ctrlKey && e.shiftKey && ["I", "J", "C"].includes(e.key.toUpperCase())) ||
            (e.ctrlKey && e.key.toUpperCase() === "U")
        ) {
            e.preventDefault();
        }
    });
}

/**
 * Validação de Licença Remota (Kill-Switch) + Telemetria em Tempo Real no Supabase
 * @param {boolean} mostrarAlerta Se true, exibe o popup nativo de aviso
 * @returns {Promise<boolean>} true se o acesso estiver liberado, false se bloqueado
 */
async function verificarAcessoSupabase(mostrarAlerta = true) {
    try {
        const ctrl = new AbortController();
        const tid = setTimeout(() => ctrl.abort(), 3500);

        // Consulta em paralelo a trava do Assaí e a trava Global
        const url = `${SUPABASE_URL}/rest/v1/controle_acesso?or=(app_name.eq.assai,app_name.eq.global)&select=*`;
        const res = await fetch(url, {
            headers: {
                "apikey": SUPABASE_KEY,
                "Authorization": `Bearer ${SUPABASE_KEY}`
            },
            signal: ctrl.signal
        });
        clearTimeout(tid);

        let configBloqueio = null;

        if (res.ok) {
            const rows = await res.json();
            if (Array.isArray(rows) && rows.length > 0) {
                const assaiRow = rows.find(r => r.app_name === "assai");
                const globalRow = rows.find(r => r.app_name === "global");

                // Se Assaí OU Global estiver desativado pelo administrador
                if (assaiRow && assaiRow.sistema_ativo === false) {
                    configBloqueio = assaiRow;
                } else if (globalRow && globalRow.sistema_ativo === false) {
                    configBloqueio = globalRow;
                }
            }
        }

        // Se bloqueado pelo administrador
        if (configBloqueio) {
            const msg = configBloqueio.mensagem_bloqueio || "Aplicativo desativado pela administração (Samack 697).";
            isAssaiBlocked = true;
            lastBlockMessage = msg;
            rawItems = [];

            // 1. Renderiza imediatamente a tela de bloqueio com cadeado vermelho no DOM
            document.body.innerHTML = `
                <div style="display:flex; flex-direction:column; align-items:center; justify-content:center; min-height:100vh; background:#0b0f19; color:#f8fafc; font-family:'Inter',sans-serif; text-align:center; padding:24px; box-sizing:border-box;">
                    <div style="font-size:3.5rem; margin-bottom:1rem; filter:drop-shadow(0 0 16px rgba(239, 68, 68, 0.5));">🔒</div>
                    <h1 style="font-size:1.8rem; color:#ef4444; margin-bottom:12px; font-weight:800; letter-spacing:-0.5px;">Acesso Suspenso pelo Administrador</h1>
                    <p style="font-size:1.05rem; color:#94a3b8; max-width:520px; line-height:1.6; margin-bottom:1.5rem;">
                        ${msg}
                    </p>
                    <div style="padding:10px 18px; background:rgba(239, 68, 68, 0.1); border:1px solid rgba(239, 68, 68, 0.3); border-radius:8px; font-family:monospace; font-size:0.82rem; color:#fca5a5; margin-bottom:2rem;">
                        STATUS: BLOQUEADO (KILL-SWITCH ATIVO NO SUPABASE)
                    </div>
                    <div style="font-size:0.85rem; color:#64748b; border-top:1px solid rgba(255, 255, 255, 0.08); padding-top:1.5rem; max-width:400px;">
                        Assaí Atacadista • Inventário D697 • by Samack 697<br>
                        Contato: <a href="mailto:felipesamackofficial@gmail.com" style="color:#38bdf8; text-decoration:none;">felipesamackofficial@gmail.com</a>
                    </div>
                </div>
            `;

            // 2. Alerta popup nativo se solicitado
            if (mostrarAlerta) {
                try {
                    alert("🔴 ACESSO SUSPENSO: " + msg);
                } catch (e) {}
            }

            // Registra tentativa bloqueada
            obterGeolocalizacaoWeb().then(geo => {
                const info = obterInfoDispositivo();
                const hwid = "WEB-" + btoa(info.userAgent + info.resolution).substring(0, 16);
                fetch(`${SUPABASE_URL}/rest/v1/logs_acesso`, {
                    method: "POST",
                    headers: {
                        "apikey": SUPABASE_KEY,
                        "Authorization": `Bearer ${SUPABASE_KEY}`,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify([{
                        data_hora: new Date().toISOString(),
                        nome_pc: `${info.deviceType} (${info.osName})`,
                        usuario_win: `Disp: ${info.deviceType} [${info.resolution}]`,
                        os_info: info.userAgent.substring(0, 100),
                        hwid: hwid,
                        ip_publico: geo.ip || "Desconhecido",
                        cidade: geo.cidade || "Desconhecida",
                        estado: geo.estado || "—",
                        pais: geo.pais || "Brasil",
                        provedor: geo.provedor || "—",
                        status: "BLOQUEADO",
                        app_name: "assai",
                        acao: "Tentativa Bloqueada",
                        detalhes_geracao: `https://rgis-samack.github.io/assai/ | Viewport: ${info.viewport}`
                    }])
                }).catch(() => {});
            });

            return false;
        }

        // Acesso Liberado
        isAssaiBlocked = false;

        // Registra acesso inicial liberado uma vez por sessão
        if (!initialTelemetriaEnviada) {
            initialTelemetriaEnviada = true;
            obterGeolocalizacaoWeb().then(geo => {
                const info = obterInfoDispositivo();
                const hwid = "WEB-" + btoa(info.userAgent + info.resolution).substring(0, 16);
                fetch(`${SUPABASE_URL}/rest/v1/logs_acesso`, {
                    method: "POST",
                    headers: {
                        "apikey": SUPABASE_KEY,
                        "Authorization": `Bearer ${SUPABASE_KEY}`,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify([{
                        data_hora: new Date().toISOString(),
                        nome_pc: `${info.deviceType} (${info.osName})`,
                        usuario_win: `Disp: ${info.deviceType} [${info.resolution}]`,
                        os_info: info.userAgent.substring(0, 100),
                        hwid: hwid,
                        ip_publico: geo.ip || "Desconhecido",
                        cidade: geo.cidade || "Desconhecida",
                        estado: geo.estado || "—",
                        pais: geo.pais || "Brasil",
                        provedor: geo.provedor || "—",
                        status: "LIBERADO",
                        app_name: "assai",
                        acao: "Acesso Assai Web",
                        detalhes_geracao: `https://rgis-samack.github.io/assai/ | Viewport: ${info.viewport}`
                    }])
                }).catch(() => {});
            });
        }

        return true;

    } catch (err) {
        console.warn("Aviso na verificação de acesso Assaí:", err);
        return true;
    }
}

// --- SUPABASE REALTIME: BLOQUEIO & DESBLOQUEIO INSTANTÂNEO (WEBSOCKET) ---
function configurarSupabaseRealtime() {
    if (!supabaseClient) return;
    try {
        if (realtimeChannel) {
            supabaseClient.removeChannel(realtimeChannel);
        }

        realtimeChannel = supabaseClient
            .channel("realtime_assai_controle_acesso")
            .on(
                "postgres_changes",
                {
                    event: "*",
                    schema: "public",
                    table: "controle_acesso"
                },
                payload => {
                    const row = payload.new || payload.old;
                    if (!row) return;

                    console.log("⚡ [Realtime Supabase] Mudança instantânea detectada:", row.app_name, "sistema_ativo =", row.sistema_ativo);

                    if (row.app_name === "assai" || row.app_name === "global") {
                        if (row.sistema_ativo === false) {
                            // Bloqueio imediato!
                            verificarAcessoSupabase(true);
                        } else if (isAssaiBlocked && row.sistema_ativo === true) {
                            // Desbloqueio instantâneo automático
                            isAssaiBlocked = false;
                            window.location.reload();
                        }
                    }
                }
            )
            .subscribe((status) => {
                if (status === "SUBSCRIBED") {
                    console.log("⚡ [Realtime Supabase] Canal conectado e ouvindo alterações instantâneas em 'controle_acesso'.");
                }
            });
    } catch (err) {
        console.warn("Aviso ao ativar Supabase Realtime:", err);
    }
}

// --- MÉTRICAS DE PRODUTIVIDADE EM TEMPO REAL ---
function registrarMetricaProdutividade(acaoNome, qtdCrachas, qtdItens, qtdAreas) {
    if (!supabaseClient || isAssaiBlocked) return;
    try {
        const info = obterInfoDispositivo();
        obterGeolocalizacaoWeb().then(geo => {
            const hwid = "WEB-" + btoa(info.userAgent + info.resolution).substring(0, 16);
            const lojaIdentificada = (currentLoja && currentLoja !== "—") ? `Loja ${currentLoja}` : "Assaí Atacadista";
            const detalhes = `${lojaIdentificada} | Crachás: ${qtdCrachas} | Itens: ${qtdItens} | Áreas: ${qtdAreas} | Arquivo: ${currentFilename || "—"} | Viewport: ${info.viewport}`;

            supabaseClient.from("logs_acesso").insert([{
                data_hora: new Date().toISOString(),
                nome_pc: `${info.deviceType} (${info.osName})`,
                usuario_win: `Disp: ${info.deviceType} [${info.resolution}]`,
                os_info: info.userAgent.substring(0, 100),
                hwid: hwid,
                ip_publico: geo.ip || "Desconhecido",
                cidade: geo.cidade || "Desconhecida",
                estado: geo.estado || "—",
                pais: geo.pais || "Brasil",
                provedor: geo.provedor || "—",
                status: "LIBERADO",
                app_name: "assai",
                acao: acaoNome,
                detalhes_geracao: detalhes
            }]).then(() => {
                console.log("📊 [Métrica Supabase] Produtividade registrada com sucesso:", detalhes);
            });
        });
    } catch (e) {
        console.warn("Aviso ao registrar métrica de produtividade:", e);
    }
}

async function obterGeolocalizacaoWeb() {
    const defaultGeo = { ip: "Desconhecido", cidade: "Desconhecida", estado: "—", pais: "Brasil", provedor: "—" };

    // Motor 1: ipwho.is
    try {
        const c1 = new AbortController();
        const t1 = setTimeout(() => c1.abort(), 2500);
        const r1 = await fetch("https://ipwho.is/", { signal: c1.signal });
        clearTimeout(t1);
        if (r1.ok) {
            const d1 = await r1.json();
            if (d1 && d1.success !== false && d1.ip) {
                return {
                    ip: d1.ip,
                    cidade: d1.city || defaultGeo.cidade,
                    estado: d1.region || defaultGeo.estado,
                    pais: d1.country || defaultGeo.pais,
                    provedor: (d1.connection && (d1.connection.isp || d1.connection.org)) || "—"
                };
            }
        }
    } catch (e1) {}

    // Motor 2: geojs.io
    try {
        const c2 = new AbortController();
        const t2 = setTimeout(() => c2.abort(), 2500);
        const r2 = await fetch("https://get.geojs.io/v1/ip/geo.json", { signal: c2.signal });
        clearTimeout(t2);
        if (r2.ok) {
            const d2 = await r2.json();
            if (d2 && d2.ip) {
                return {
                    ip: d2.ip,
                    cidade: d2.city || defaultGeo.cidade,
                    estado: d2.region || defaultGeo.estado,
                    pais: d2.country || defaultGeo.pais,
                    provedor: d2.organization_name || d2.organization || "—"
                };
            }
        }
    } catch (e2) {}

    // Motor 3: freeipapi.com
    try {
        const c3 = new AbortController();
        const t3 = setTimeout(() => c3.abort(), 2500);
        const r3 = await fetch("https://freeipapi.com/api/json/", { signal: c3.signal });
        clearTimeout(t3);
        if (r3.ok) {
            const d3 = await r3.json();
            if (d3 && d3.ipAddress) {
                return {
                    ip: d3.ipAddress,
                    cidade: d3.cityName || defaultGeo.cidade,
                    estado: d3.regionName || defaultGeo.estado,
                    pais: d3.countryName || defaultGeo.pais,
                    provedor: "—"
                };
            }
        }
    } catch (e3) {}

    // Motor 4: ipify.org
    try {
        const r4 = await fetch("https://api.ipify.org?format=json");
        if (r4.ok) {
            const d4 = await r4.json();
            defaultGeo.ip = d4.ip || defaultGeo.ip;
        }
    } catch (e4) {}

    return defaultGeo;
}

function configurarDragAndDrop() {
    const overlay = document.getElementById("drag-overlay");
    window.addEventListener("dragover", e => {
        e.preventDefault();
        overlay.classList.add("drag-active");
    });
    window.addEventListener("dragleave", e => {
        if (e.relatedTarget === null) {
            overlay.classList.remove("drag-active");
        }
    });
    window.addEventListener("drop", e => {
        e.preventDefault();
        overlay.classList.remove("drag-active");
        if (e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files.length > 0) {
            processarArquivo(e.dataTransfer.files[0]);
        }
    });
}

function configurarEventos() {
    const btnSelect = document.getElementById("btn-file-select");
    const fileInput = document.getElementById("file-input");

    btnSelect.addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", e => {
        if (e.target.files && e.target.files.length > 0) {
            processarArquivo(e.target.files[0]);
        }
    });

    document.getElementById("btn-gerar-assai")?.addEventListener("click", () => gerarPdfAssai());
    document.getElementById("input-inicio")?.addEventListener("input", atualizarListaFiltrada);
    document.getElementById("input-fim")?.addEventListener("input", atualizarListaFiltrada);

    // Modal de Termos de Uso & Licença Comercial
    const modalTermos = document.getElementById("modal-termos");
    const btnAbrirTermos = document.getElementById("btn-abrir-termos");
    const btnFecharTermos = document.getElementById("btn-fechar-termos");
    const btnEntendiTermos = document.getElementById("btn-entendi-termos");

    const abrirModal = () => {
        if (modalTermos) modalTermos.classList.add("active");
    };
    const fecharModal = () => {
        if (modalTermos) modalTermos.classList.remove("active");
    };

    btnAbrirTermos?.addEventListener("click", abrirModal);
    btnFecharTermos?.addEventListener("click", fecharModal);
    btnEntendiTermos?.addEventListener("click", fecharModal);

    modalTermos?.addEventListener("click", e => {
        if (e.target === modalTermos) fecharModal();
    });

    document.addEventListener("keydown", e => {
        if (e.key === "Escape" && modalTermos?.classList.contains("active")) {
            fecharModal();
        }
    });
}

function processarArquivo(file) {
    if (isAssaiBlocked) {
        alert("🔴 ACESSO SUSPENSO: " + (lastBlockMessage || "Aplicativo desativado pela administração."));
        return;
    }
    const reader = new FileReader();
    const isCsv = file.name.toLowerCase().endsWith(".csv");

    reader.onload = e => {
        try {
            let rows = [];
            if (isCsv) {
                const text = new TextDecoder("utf-8").decode(e.target.result);
                rows = parseCsvText(text);
            } else {
                const data = new Uint8Array(e.target.result);
                const workbook = XLSX.read(data, { type: "array" });
                const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
                rows = XLSX.utils.sheet_to_json(firstSheet, { header: 1, defval: "" });
            }
            processarLinhasFormatadas(rows, file.name);
        } catch (err) {
            alert("Erro ao ler o arquivo: " + err.message);
        }
    };
    reader.readAsArrayBuffer(file);
}

function parseCsvText(text) {
    const lines = text.split(/\r\n|\n/);
    if (!lines.length) return [];
    
    const firstLine = lines[0];
    const delim = firstLine.includes(";") ? ";" : (firstLine.includes("\t") ? "\t" : ",");

    const rows = [];
    for (let line of lines) {
        if (!line.trim()) continue;
        const parts = line.split(delim).map(p => p.replace(/^["']|["']$/g, '').trim());
        rows.push(parts);
    }
    return rows;
}

function normStr(s) {
    return s === null || s === undefined ? "" : String(s).trim().toLowerCase();
}

/**
 * Remove sequências de zeros à esquerda de códigos (SKU / Reduzido)
 * Ex: "0000000008209" -> "8209"
 * Ex: "0000000004669" -> "4669"
 * Ex: "000113048" -> "113048"
 * Ex: "7896013102045" -> "7896013102045" (EAN de 13 dígitos mantido)
 */
function limparZerosEsquerda(val) {
    if (!val && val !== 0) return "";
    const st = String(val).trim();
    if (!st) return "";
    const cleaned = st.replace(/^0+/, '');
    return cleaned || "0";
}

/**
 * Regra Especial de Quantidade do Assaí:
 * Se a quantidade terminar com '.000' ou ',000', desconsidera os 3 zeros finais.
 * Ex: '168.000' -> '168'
 * Ex: '3.600.000' -> '3.600'
 * Ex: '1.680.000' -> '1.680'
 * Ex: '502.079' -> '502.079' (mantém decimais reais)
 */
function formatarQuantidadeAssai(qtdRaw) {
    if (qtdRaw === null || qtdRaw === undefined || qtdRaw === "") return "0";
    let s = String(qtdRaw).trim();
    if (!s) return "0";

    if (s.endsWith(".000") || s.endsWith(",000")) {
        s = s.slice(0, -4);
    }
    return s || "0";
}

function processarLinhasFormatadas(rows, filename) {
    if (!rows || rows.length < 2) {
        alert("Planilha vazia ou formato inválido.");
        return;
    }

    currentFilename = filename || "";
    // Detecta número da loja a partir do nome do arquivo
    const matchLoja = (filename || "").match(/(\d{3,5})/);
    if (matchLoja) {
        currentLoja = matchLoja[1];
    }

    const headerRow = rows[0].map(h => normStr(h));
    
    const aliases = {
        area: ["area", "área", "tag"],
        sku: ["sku", "skul", "codigo interno", "código interno", "codinterno", "cod_interno"],
        barcode: ["barcode", "codbarras", "cod_barras", "codigo de barras", "código de barras", "ean", "produto", "cod"],
        descricao: ["descricao", "descrição", "desc", "item"],
        quantidade: ["quantidade", "qtd", "quant"],
        loja: ["loja", "filial", "unidade"]
    };

    const colMap = {};
    for (let key in aliases) {
        let foundIdx = -1;
        for (let alias of aliases[key]) {
            foundIdx = headerRow.findIndex(h => h.includes(alias));
            if (foundIdx !== -1) break;
        }
        colMap[key] = foundIdx;
    }

    if (colMap.area === -1) colMap.area = 0;
    if (colMap.sku === -1) colMap.sku = 1;
    if (colMap.barcode === -1) colMap.barcode = 2;
    if (colMap.descricao === -1) colMap.descricao = 3;
    if (colMap.quantidade === -1) colMap.quantidade = 4;

    const dataRows = rows.slice(1).filter(r => r && r.length > 0 && r[colMap.area] !== "");

    // Ordenação por Área crescente
    dataRows.sort((a, b) => {
        const areaA = String(a[colMap.area] || "").trim();
        const areaB = String(b[colMap.area] || "").trim();
        const numA = parseInt(areaA, 10);
        const numB = parseInt(areaB, 10);
        if (!isNaN(numA) && !isNaN(numB)) return numA - numB;
        return areaA.localeCompare(areaB);
    });

    rawItems = [];
    dataRows.forEach(row => {
        const areaVal = String(row[colMap.area] || "").trim();
        if (!areaVal) return;

        // Limpeza de zeros à esquerda para SKU e Barcode (códigos reduzidos)
        const skuRaw = String(row[colMap.sku] || "").trim();
        const skuVal = limparZerosEsquerda(skuRaw);

        const barcodeRaw = String(row[colMap.barcode] || "").trim();
        const barcodeVal = limparZerosEsquerda(barcodeRaw);

        const descVal = String(row[colMap.descricao] || "").trim().toUpperCase();
        
        // Aplicação da regra de quantidade
        const qtdRaw = String(row[colMap.quantidade] || "").trim();
        const qtdVal = formatarQuantidadeAssai(qtdRaw);

        rawItems.push({
            area: areaVal,
            sku: skuVal || skuRaw || "—",
            barcode: barcodeVal || barcodeRaw || "—",
            descricao: descVal || "—",
            quantidade: qtdVal || "0"
        });
    });

    if (colMap.loja !== -1 && dataRows.length > 0 && currentLoja === "—") {
        const lVal = String(dataRows[0][colMap.loja] || "").trim();
        if (lVal) currentLoja = lVal;
    }

    const lojaTxt = (currentLoja && currentLoja !== "—") ? ` • Loja ${currentLoja}` : "";
    const statusEl = document.getElementById("status-text");
    if (statusEl) {
        statusEl.innerText = `✅ ${rawItems.length} item(ns) carregado(s) com sucesso${lojaTxt} (${filename})`;
        statusEl.style.color = "var(--green-primary)";
        statusEl.style.fontWeight = "bold";
    }

    atualizarListaFiltrada();
}

function atualizarListaFiltrada() {
    const iniVal = document.getElementById("input-inicio").value.trim();
    const fimVal = document.getElementById("input-fim").value.trim();

    let filtered = rawItems;
    if (iniVal || fimVal) {
        const minArea = iniVal ? parseInt(iniVal, 10) : 0;
        const maxArea = fimVal ? parseInt(fimVal, 10) : 999999;
        filtered = rawItems.filter(item => {
            const num = parseInt(item.area, 10);
            if (!isNaN(num)) return num >= minArea && num <= maxArea;
            return true;
        });
    }

    const emptyContainer = document.getElementById("empty-state-container");
    const tableElement = document.getElementById("data-table");
    const tableBody = document.getElementById("table-body");

    if (filtered && filtered.length > 0) {
        if (emptyContainer) emptyContainer.style.display = "none";
        if (tableElement) tableElement.style.display = "table";
    } else {
        if (emptyContainer) emptyContainer.style.display = "flex";
        if (tableElement) tableElement.style.display = "none";
    }

    tableBody.innerHTML = "";
    const uniqueAreas = new Set();

    filtered.forEach(item => {
        uniqueAreas.add(item.area);
        const tr = document.createElement("tr");
        tr.innerHTML = `
            <td class="center"><b>${item.area}</b></td>
            <td class="center font-mono"><b>${item.sku}</b></td>
            <td class="center font-mono" style="color:#00e5ff; font-weight:800;"><b>${item.barcode}</b></td>
            <td><b>${item.descricao}</b></td>
            <td class="center" style="font-weight:800; color:var(--assai-yellow); font-size:1.15rem;">${item.quantidade}</td>
        `;
        tableBody.appendChild(tr);
    });

    const totalItens = filtered.length;

    document.getElementById("val-total-itens").innerText = `${totalItens.toLocaleString("pt-BR")} itens`;
    document.getElementById("val-total-areas").innerText = `${uniqueAreas.size} Áreas`;
    document.getElementById("val-pags-total").innerText = `${totalItens} págs A4`;
}

function drawAutoFitTextJS(doc, text, fontStyle, maxFontSize, minFontSize, maxWidth, x, y, align = "left") {
    if (!text && text !== 0) return;
    const str = String(text).trim();
    if (!str) return;

    let fontSize = maxFontSize;
    doc.setFont("helvetica", fontStyle);
    doc.setFontSize(fontSize);

    while (fontSize > minFontSize) {
        if (doc.getTextWidth(str) <= maxWidth) break;
        fontSize -= 0.5;
        doc.setFontSize(fontSize);
    }
    doc.text(str, x, y, { align: align });
}

function gerarPdfAssai() {
    if (isAssaiBlocked) {
        alert("🔴 ACESSO SUSPENSO: " + (lastBlockMessage || "Aplicativo desativado pela administração."));
        return;
    }
    if (!rawItems || rawItems.length === 0) {
        alert("Carregue um arquivo de contagem do Assaí antes de gerar o PDF.");
        return;
    }

    const iniVal = document.getElementById("input-inicio").value.trim();
    const fimVal = document.getElementById("input-fim").value.trim();

    let filtered = rawItems;
    if (iniVal || fimVal) {
        const minArea = iniVal ? parseInt(iniVal, 10) : 0;
        const maxArea = fimVal ? parseInt(fimVal, 10) : 999999;
        filtered = rawItems.filter(item => {
            const num = parseInt(item.area, 10);
            if (!isNaN(num)) return num >= minArea && num <= maxArea;
            return true;
        });
    }

    if (filtered.length === 0) {
        alert("Nenhum item encontrado dentro do filtro de área informado.");
        return;
    }

    const { jsPDF } = window.jspdf;
    // A4 Paisagem / Horizontal (841.89 x 595.28 pt)
    const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });

    for (let i = 0; i < filtered.length; i++) {
        if (i > 0) doc.addPage();
        const isFirstOrLast = (i === 0 || i === filtered.length - 1 || Math.random() < 0.25);
        desenharCardAssaiPerfeito(doc, filtered[i], isFirstOrLast);
    }

    const pdfBlob = doc.output("blob");
    currentPdfBlobUrl = URL.createObjectURL(pdfBlob);
    window.open(currentPdfBlobUrl, "_blank");

    // Registro de Métrica de Produtividade em Tempo Real no Supabase
    const totalAreas = new Set(filtered.map(it => it.area)).size;
    const totalItens = filtered.reduce((acc, it) => acc + (parseFloat(String(it.quantidade || "0").replace(",", ".")) || 1), 0);
    registrarMetricaProdutividade("Geração Crachás Assaí", filtered.length, Math.round(totalItens), totalAreas);
}

function desenharCardAssaiPerfeito(doc, item, isFirstOrLast) {
    const PAGE_W = 841.89;
    const PAGE_H = 595.28;

    const margin_x = 30.0;
    const margin_y = 30.0;
    const X_LEFT = margin_x;
    const X_RIGHT = PAGE_W - margin_x;
    const W = X_RIGHT - X_LEFT; // 781.89 pt
    const CARD_H = PAGE_H - (margin_y * 2); // 535.28 pt
    const yStart = margin_y;

    doc.saveGraphicsState();

    // Assinatura discreta "by Samack 697"
    if (isFirstOrLast) {
        doc.setFont("helvetica", "bold");
        doc.setFontSize(15);
        doc.setTextColor(243, 112, 33); // Laranja Assaí
        doc.text("by Samack 697", X_LEFT, margin_y - 10);
    }

    doc.setLineWidth(2.0);
    doc.setDrawColor(0, 0, 0);
    doc.setTextColor(0, 0, 0);

    // 1. Moldura Externa A4
    doc.rect(X_LEFT, yStart, W, CARD_H);

    // Linhas horizontais divisórias
    const l1 = yStart + 130.0; // Abaixo de Descrição
    const l2 = yStart + 245.0; // Abaixo de SKU / Área
    const l3 = yStart + 295.0; // Abaixo dos headers Produto / Quantidade

    doc.setLineWidth(1.2);
    [l1, l2, l3].forEach(ly => {
        doc.line(X_LEFT, ly, X_RIGHT, ly);
    });

    // Linha vertical divisória entre Produto (66%) e Quantidade (34%)
    const xSplit = X_LEFT + (W * 0.66);
    doc.line(xSplit, l2, xSplit, yStart + CARD_H);

    // --- ROW 1: DESCRIÇÃO (Superior) ---
    doc.setFont("helvetica", "normal");
    doc.setFontSize(20);
    doc.text("DESCRIÇÃO", X_LEFT + (W / 2), yStart + 35, { align: "center" });

    // Texto da Descrição (Centralizado em negrito com proteção de margens)
    drawAutoFitTextJS(doc, item.descricao, "bold", 36, 14, W - 40, X_LEFT + (W / 2), yStart + 95, "center");

    // --- ROW 2: SKU & ÁREA (Meio - no lugar da descrição) ---
    // SKU (Esquerda) - Fonte ampliada em negrito
    const max_w_sku = (W * 0.64) - 30;
    drawAutoFitTextJS(doc, item.sku, "bold", 82, 32, max_w_sku, X_LEFT + 22, yStart + 215, "left");

    // ÁREA (Direita) - Fonte ampliada em negrito
    const max_w_area = (W * 0.34) - 30;
    drawAutoFitTextJS(doc, item.area, "bold", 76, 32, max_w_area, X_RIGHT - 22, yStart + 215, "right");

    // --- ROW 3: CABEÇALHOS PRODUTO & QUANTIDADE ---
    doc.setFont("helvetica", "normal");
    doc.setFontSize(22);
    doc.text("PRODUTO", X_LEFT + 25, yStart + 278);
    doc.text("QUANTIDADE", X_RIGHT - 25, yStart + 278, { align: "right" });

    // --- ROW 4: VALORES PRODUTO (BARCODE/REDUZIDO) & QUANTIDADE (GIGANTES EM NEGRITO) ---
    // Código de Barras / Reduzido sem zeros inúteis
    const max_w_bar = (W * 0.66) - 45;
    drawAutoFitTextJS(doc, item.barcode, "bold", 76, 26, max_w_bar, X_LEFT + 20, yStart + 435, "left");

    // Quantidade formatada sem .000
    const max_w_qtd = (W * 0.34) - 45;
    drawAutoFitTextJS(doc, item.quantidade, "bold", 86, 28, max_w_qtd, X_RIGHT - 25, yStart + 438, "right");

    doc.restoreGraphicsState();
}
