import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Play,
  CheckCircle2,
  XCircle,
  Beef,
  Sprout,
  Package,
  Calculator,
  MessageSquare,
  Cpu,
  Smartphone,
  Building2,
  ShieldCheck,
  Clock,
  TrendingUp,
  ChevronDown,
  Send,
  ExternalLink,
  Mail,
  Phone,
  Globe,
  Mic,
  Bot,
  Sparkles,
} from "lucide-react";
import BrandLogo from "../components/BrandLogo";

const WHATSAPP_NUMBER = "5491176850348";
const buildWhatsAppUrl = (text) =>
  `https://wa.me/${WHATSAPP_NUMBER}?text=${encodeURIComponent(text)}`;

export default function PromoLanding() {
  const [activeMockupTab, setActiveMockupTab] = useState("ganaderia");
  const [videoPlaying, setVideoPlaying] = useState(false);
  const [openFaq, setOpenFaq] = useState(0);

  // Formulario de contacto / demo
  const [formData, setFormData] = useState({
    nombre: "",
    establecimiento: "",
    telefono: "",
    actividad: "Mixto (Ganadería y Agricultura)",
    mensaje: "",
  });
  const [formError, setFormError] = useState("");
  const [formSubmitted, setFormSubmitted] = useState(false);

  const handleFormSubmit = (e) => {
    e.preventDefault();
    if (!formData.nombre.trim() || !formData.telefono.trim()) {
      setFormError(
        "Por favor completá tu nombre y teléfono/WhatsApp para coordinar la demo.",
      );
      return;
    }
    setFormError("");
    setFormSubmitted(true);
  };

  const faqs = [
    {
      q: "¿Cómo funciona Agro Gestión en el día a día?",
      a: "El sistema organiza el campo en tres áreas conectadas: Ganadería (potreros, hacienda y pesajes con cálculo automático de GDPV), Agricultura (lotes, campañas y labores) y Administración (galpón de insumos). Cada movimiento o labor actualiza los indicadores y descuenta el stock en tiempo real.",
    },
    {
      q: "¿Cómo funciona el Chatbot IA en WhatsApp?",
      a: "Es una extensión opcional que vincula tu número de WhatsApp con tu base de datos de Agro Gestión. Podés escribirle o mandarle un audio desde el tractor o la manga para consultar stock, pedir la ganancia diaria de una caravana o registrar una fumigación sin tener que abrir el navegador.",
    },
    {
      q: "¿Qué necesito para comenzar a utilizar el sistema?",
      a: "Solo una computadora, tablet o teléfono con navegador web y conexión a internet. No requiere instalar programas pesados ni comprar balanzas electrónicas o bastones RFID desde el primer día: podés cargar pesajes y labores de forma manual y ágil.",
    },
    {
      q: "¿Puedo acceder desde el celular en el lote o la manga?",
      a: "Sí. Toda la interfaz web es 100% adaptable a pantallas móviles, permitiéndote consultar stock, formular raciones con las calculadoras zootécnicas o registrar movimientos directamente desde el campo.",
    },
    {
      q: "¿Cómo se implementa y si tengo varios campos?",
      a: "Configuramos tu entorno independiente con tus establecimientos, potreros, lotes agrícolas e inventario inicial. Si sos asesor agronómico, veterinario o administrás múltiples campos, podés alternar entre establecimientos desde un mismo panel con un clic.",
    },
    {
      q: "¿Se puede sumar automatización de manga con balanza más adelante?",
      a: "Sí. El núcleo web funciona completo por sí solo, y cuando tu operación lo requiera podés acoplar el Kit Hardware IoT (balanza electrónica + lector RFID 134.2 kHz con guardado sin internet y sincronización automática por Wi-Fi).",
    },
    {
      q: "¿Qué soporte ofrecen y cuál es el costo?",
      a: "Brindamos acompañamiento directo en la puesta en marcha, capacitación inicial y soporte técnico continuo por WhatsApp. Los planes se adaptan a la escala del establecimiento (productor individual, asesor multi-campo y extensiones IA). Solicitá una demostración y te pasamos una propuesta a medida.",
    },
  ];

  return (
    <div
      style={{
        backgroundColor: "#f6f5f0",
        color: "#18221b",
        minHeight: "100vh",
      }}
    >
      {/* ================= NAVBAR SUPERIOR ================= */}
      <header
        style={{
          position: "sticky",
          top: 0,
          zIndex: 50,
          backgroundColor: "rgba(246, 245, 240, 0.92)",
          backdropFilter: "blur(10px)",
          borderBottom: "1px solid #e2e0d8",
        }}
      >
        <div
          style={{
            maxWidth: "1200px",
            margin: "0 auto",
            padding: "0.85rem 1.5rem",
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: "1rem",
            flexWrap: "wrap",
          }}
        >
          <BrandLogo variant="dark" size="md" />

          <nav
            style={{
              display: "flex",
              alignItems: "center",
              gap: "1.5rem",
              fontSize: "0.88rem",
              fontWeight: 600,
              color: "#5a665d",
            }}
          >
            <a
              href="#problema"
              style={{ color: "inherit", textDecoration: "none" }}
            >
              Por qué cambiar
            </a>
            <a
              href="#modulos"
              style={{ color: "inherit", textDecoration: "none" }}
            >
              Módulos
            </a>
            <a
              href="#chatbot-ia"
              style={{ color: "inherit", textDecoration: "none" }}
            >
              Asistente WhatsApp
            </a>
            <a
              href="#experiencia"
              style={{ color: "inherit", textDecoration: "none" }}
            >
              El Sistema
            </a>
            <a href="#faq" style={{ color: "inherit", textDecoration: "none" }}>
              Preguntas
            </a>
          </nav>

          <div
            style={{ display: "flex", alignItems: "center", gap: "0.65rem" }}
          >
            <Link
              to="/potreros"
              className="promo-btn-outline"
              style={{
                padding: "0.5rem 0.95rem",
                borderRadius: "8px",
                fontSize: "0.84rem",
                fontWeight: 700,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.4rem",
              }}
            >
              <span>Entrar a la App</span>
              <ExternalLink size={14} />
            </Link>
            <a
              href="#solicitar-demo"
              className="promo-btn-primary"
              style={{
                padding: "0.55rem 1.1rem",
                borderRadius: "8px",
                fontSize: "0.84rem",
                fontWeight: 700,
                textDecoration: "none",
              }}
            >
              Solicitar demo
            </a>
          </div>
        </div>
      </header>

      {/* ================= A. HERO PRINCIPAL ================= */}
      <section
        style={{
          maxWidth: "1200px",
          margin: "0 auto",
          padding: "4rem 1.5rem 3.5rem",
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(340px, 1fr))",
          gap: "3rem",
          alignItems: "center",
        }}
      >
        <div className="promo-fade-up">
          <div
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: "0.5rem",
              padding: "0.35rem 0.85rem",
              borderRadius: "999px",
              backgroundColor: "#e8f0ea",
              border: "1px solid #c5dacb",
              color: "#243e2b",
              fontSize: "0.78rem",
              fontWeight: 700,
              marginBottom: "1.25rem",
            }}
          >
            <span
              style={{
                width: "8px",
                height: "8px",
                borderRadius: "50%",
                backgroundColor: "#356844",
              }}
            />
            <span>SOFTWARE AGROPECUARIO + IA WHATSAPP • MB SOFTWARE</span>
          </div>

          <h1
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(2.5rem, 4.5vw, 3.65rem)",
              fontWeight: 400,
              lineHeight: 1.08,
              color: "#132116",
              margin: "0 0 1.25rem 0",
              letterSpacing: "-0.01em",
            }}
          >
            Control total del campo: de la manga y el lote al{" "}
            <span style={{ fontStyle: "italic", color: "#356844" }}>
              margen bruto real
            </span>
            .
          </h1>

          <p
            style={{
              fontSize: "1.05rem",
              lineHeight: 1.65,
              color: "#5a665d",
              margin: "0 0 2rem 0",
              maxWidth: "540px",
            }}
          >
            Dejá atrás las libretas de manga y los Excel desarticulados.
            Centralizá el seguimiento de hacienda (GDPV), campañas agrícolas,
            stock de galpón y 16 calculadoras zootécnicas, con opción de operar
            todo conversando con tu Asistente IA en WhatsApp.
          </p>

          <div
            style={{
              display: "flex",
              gap: "0.85rem",
              flexWrap: "wrap",
              marginBottom: "2rem",
            }}
          >
            <a
              href="#solicitar-demo"
              className="promo-btn-primary"
              style={{
                padding: "0.85rem 1.5rem",
                borderRadius: "10px",
                fontSize: "0.95rem",
                fontWeight: 700,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.55rem",
              }}
            >
              <span>Solicitar una demostración</span>
              <ArrowRight size={18} />
            </a>

            <a
              href="#demostracion"
              className="promo-btn-outline"
              style={{
                padding: "0.85rem 1.35rem",
                borderRadius: "10px",
                fontSize: "0.95rem",
                fontWeight: 700,
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "0.5rem",
                backgroundColor: "#ffffff",
              }}
            >
              <Play size={16} fill="#132116" />
              <span>Ver cómo funciona</span>
            </a>
          </div>

          <div
            style={{
              display: "flex",
              gap: "1.5rem",
              flexWrap: "wrap",
              fontSize: "0.82rem",
              color: "#5a665d",
              fontWeight: 600,
            }}
          >
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
              }}
            >
              <CheckCircle2 size={16} color="#356844" /> Sin instalar programas
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
              }}
            >
              <CheckCircle2 size={16} color="#356844" /> Opcional Chatbot IA en
              WhatsApp
            </span>
            <span
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.35rem",
              }}
            >
              <CheckCircle2 size={16} color="#356844" /> Multi-establecimiento
            </span>
          </div>
        </div>

        {/* MOCKUP REALISTA INTERACTIVO DEL SISTEMA */}
        <div
          style={{
            backgroundColor: "#132116",
            borderRadius: "18px",
            padding: "1.1rem",
            boxShadow: "0 25px 50px -12px rgba(19, 33, 22, 0.28)",
            border: "1px solid #243e2b",
          }}
        >
          {/* Barra superior tipo navegador */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              paddingBottom: "0.85rem",
              marginBottom: "0.85rem",
              borderBottom: "1px solid #243e2b",
            }}
          >
            <div style={{ display: "flex", gap: "0.4rem" }}>
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "50%",
                  backgroundColor: "#c87d32",
                }}
              />
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "50%",
                  backgroundColor: "#68b07d",
                }}
              />
              <span
                style={{
                  width: "10px",
                  height: "10px",
                  borderRadius: "50%",
                  backgroundColor: "#356844",
                }}
              />
            </div>
            <span
              style={{
                fontSize: "0.74rem",
                color: "#8fb99a",
                backgroundColor: "#1a2e1f",
                padding: "0.2rem 0.75rem",
                borderRadius: "6px",
                fontWeight: 600,
              }}
            >
              Establecimiento: El Ombú (450 ha)
            </span>
          </div>

          {/* Vista previa realista interna */}
          <div
            style={{
              backgroundColor: "#f6f5f0",
              borderRadius: "12px",
              padding: "1.15rem",
              color: "#18221b",
            }}
          >
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                marginBottom: "1rem",
                flexWrap: "wrap",
                gap: "0.5rem",
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 700,
                    color: "#5a665d",
                    textTransform: "uppercase",
                  }}
                >
                  Tablero Operativo en Vivo
                </div>
                <div
                  style={{
                    fontSize: "1.05rem",
                    fontWeight: 800,
                    color: "#132116",
                  }}
                >
                  Resumen de Campaña & Rodeo
                </div>
              </div>
              <span
                style={{
                  backgroundColor: "#e8f0ea",
                  color: "#243e2b",
                  padding: "0.25rem 0.6rem",
                  borderRadius: "6px",
                  fontSize: "0.74rem",
                  fontWeight: 700,
                }}
              >
                Datos sincronizados
              </span>
            </div>

            {/* Tarjetas KPI simulando la interfaz real */}
            <div
              style={{
                display: "grid",
                gridTemplateColumns: "1fr 1fr",
                gap: "0.75rem",
                marginBottom: "0.85rem",
              }}
            >
              <div
                style={{
                  backgroundColor: "#ffffff",
                  border: "1px solid #e2e0d8",
                  borderRadius: "10px",
                  padding: "0.85rem",
                }}
              >
                <div
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    color: "#5a665d",
                  }}
                >
                  GANANCIA DIARIA (GDPV)
                </div>
                <div
                  style={{
                    fontSize: "1.35rem",
                    fontWeight: 800,
                    color: "#132116",
                    margin: "0.15rem 0",
                  }}
                >
                  875 g/día
                </div>
                <div
                  style={{
                    fontSize: "0.72rem",
                    color: "#356844",
                    fontWeight: 600,
                  }}
                >
                  +25 g sobre meta • 92 días a faena
                </div>
              </div>

              <div
                style={{
                  backgroundColor: "#ffffff",
                  border: "1px solid #e2e0d8",
                  borderRadius: "10px",
                  padding: "0.85rem",
                }}
              >
                <div
                  style={{
                    fontSize: "0.7rem",
                    fontWeight: 700,
                    color: "#5a665d",
                  }}
                >
                  MARGEN BRUTO LOTE MAÍZ
                </div>
                <div
                  style={{
                    fontSize: "1.35rem",
                    fontWeight: 800,
                    color: "#132116",
                    margin: "0.15rem 0",
                  }}
                >
                  USD 640 /ha
                </div>
                <div
                  style={{
                    fontSize: "0.72rem",
                    color: "#c87d32",
                    fontWeight: 600,
                  }}
                >
                  Insumos descontados del galpón
                </div>
              </div>
            </div>

            {/* Fila de estado de stock */}
            <div
              style={{
                backgroundColor: "#ffffff",
                border: "1px solid #e2e0d8",
                borderRadius: "10px",
                padding: "0.75rem 0.9rem",
                display: "flex",
                justifyContent: "space-between",
                alignItems: "center",
                fontSize: "0.8rem",
              }}
            >
              <div>
                <strong style={{ color: "#132116" }}>Galpón de Insumos:</strong>{" "}
                <span style={{ color: "#5a665d" }}>
                  Glifosato 66% (650 L disp.)
                </span>
              </div>
              <span
                style={{
                  backgroundColor: "#fdf6ee",
                  color: "#c87d32",
                  padding: "0.15rem 0.5rem",
                  borderRadius: "5px",
                  fontWeight: 700,
                  fontSize: "0.72rem",
                }}
              >
                Stock OK
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* ================= B. PROBLEMA Y SOLUCIÓN ================= */}
      <section
        id="problema"
        style={{
          backgroundColor: "#ffffff",
          borderTop: "1px solid #e2e0d8",
          borderBottom: "1px solid #e2e0d8",
          padding: "4.5rem 1.5rem",
        }}
      >
        <div style={{ maxWidth: "1140px", margin: "0 auto" }}>
          <div style={{ maxWidth: "680px", marginBottom: "2.75rem" }}>
            <span
              style={{
                fontSize: "0.78rem",
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "#c87d32",
              }}
            >
              Del cuaderno de campo al control real
            </span>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(2rem, 3.5vw, 2.75rem)",
                fontWeight: 400,
                color: "#132116",
                margin: "0.35rem 0 0.75rem 0",
              }}
            >
              El costo oculto de llevar el campo en papeles sueltos
            </h2>
            <p style={{ color: "#5a665d", fontSize: "1rem", margin: 0 }}>
              Cuando los datos de la manga, el galpón y las pulverizaciones no
              se hablan entre sí, las decisiones llegan tarde. Agro Gestión
              conecta cada área automáticamente.
            </p>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
              gap: "1.75rem",
            }}
          >
            {/* Columna Problemas */}
            <div
              style={{
                backgroundColor: "#f6f5f0",
                border: "1px solid #e2e0d8",
                borderRadius: "14px",
                padding: "1.75rem",
              }}
            >
              <h3
                style={{
                  fontSize: "1.05rem",
                  fontWeight: 800,
                  color: "#132116",
                  margin: "0 0 1.25rem 0",
                }}
              >
                Situación habitual sin sistema
              </h3>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "1rem",
                }}
              >
                {[
                  "Pesajes anotados en libretas o grupos de WhatsApp que nadie cruza para ver si una tropa se frenó.",
                  "Bidones de agroquímicos o bolsas de semilla que faltan en el galpón sin registro de en qué lote se usaron.",
                  "Planillas de Excel distintas para cada campaña donde las fórmulas se rompen y se pierde el historial.",
                  "Conocer el margen real de un lote recién meses después de cosechar y liquidar.",
                ].map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      gap: "0.75rem",
                      alignItems: "flex-start",
                    }}
                  >
                    <XCircle
                      size={19}
                      color="#b91c1c"
                      style={{ flexShrink: 0, marginTop: "2px" }}
                    />
                    <span
                      style={{
                        fontSize: "0.92rem",
                        color: "#5a665d",
                        lineHeight: 1.5,
                      }}
                    >
                      {item}
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Columna Soluciones */}
            <div
              style={{
                backgroundColor: "#132116",
                color: "#f6f5f0",
                borderRadius: "14px",
                padding: "1.75rem",
              }}
            >
              <h3
                style={{
                  fontSize: "1.05rem",
                  fontWeight: 800,
                  color: "#e8f0ea",
                  margin: "0 0 1.25rem 0",
                }}
              >
                Cómo lo resuelve Agro Gestión
              </h3>
              <div
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "1rem",
                }}
              >
                {[
                  "Al cargar un pesaje, calcula al instante la ganancia diaria (GDPV), el desvío y los días exactos a faena.",
                  "Al registrar una siembra o pulverización, descuenta automáticamente la dosis por hectárea del galpón.",
                  "Unifica ganadería, agricultura e inventario en una base segura con trazabilidad histórica por animal y lote.",
                  "Muestra el costo acumulado por hectárea y el Margen Bruto proyectado antes de levantar la cosecha.",
                ].map((item, idx) => (
                  <div
                    key={idx}
                    style={{
                      display: "flex",
                      gap: "0.75rem",
                      alignItems: "flex-start",
                    }}
                  >
                    <CheckCircle2
                      size={19}
                      color="#68b07d"
                      style={{ flexShrink: 0, marginTop: "2px" }}
                    />
                    <span
                      style={{
                        fontSize: "0.92rem",
                        color: "#dce6df",
                        lineHeight: 1.5,
                      }}
                    >
                      {item}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= C. DEMOSTRACIÓN DEL SISTEMA ================= */}
      <section
        id="demostracion"
        style={{
          maxWidth: "1140px",
          margin: "0 auto",
          padding: "4.5rem 1.5rem",
        }}
      >
        <div
          style={{
            textAlign: "center",
            maxWidth: "700px",
            margin: "0 auto 2.5rem",
          }}
        >
          <span
            style={{
              fontSize: "0.78rem",
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: "#356844",
            }}
          >
            Recorrido guiado
          </span>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(2rem, 3.5vw, 2.75rem)",
              fontWeight: 400,
              color: "#132116",
              margin: "0.35rem 0 0.75rem 0",
            }}
          >
            Mirá cómo se opera el campo en menos de 2 minutos
          </h2>
          <p style={{ color: "#5a665d", fontSize: "0.98rem", margin: 0 }}>
            Un vistazo directo al flujo de trabajo entre potreros, ficha
            individual de hacienda, lotes agrícolas y el descuento automático de
            insumos.
          </p>
        </div>

        {/* Reproductor Integrado Interactivo */}
        <div
          style={{
            backgroundColor: "#132116",
            borderRadius: "18px",
            overflow: "hidden",
            border: "1px solid #243e2b",
            boxShadow: "0 20px 40px -10px rgba(19, 33, 22, 0.22)",
          }}
        >
          {!videoPlaying ? (
            <div
              style={{
                padding: "4.5rem 2rem",
                textAlign: "center",
                background:
                  "radial-gradient(circle at 30% 20%, rgba(53, 104, 68, 0.45), rgba(19, 33, 22, 0.98))",
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "1.25rem",
              }}
            >
              <button
                onClick={() => setVideoPlaying(true)}
                aria-label="Reproducir demostración interactiva"
                style={{
                  width: "76px",
                  height: "76px",
                  borderRadius: "50%",
                  backgroundColor: "#c87d32",
                  border: "4px solid rgba(255,255,255,0.2)",
                  color: "#ffffff",
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "center",
                  cursor: "pointer",
                  boxShadow: "0 12px 24px rgba(0,0,0,0.3)",
                }}
              >
                <Play size={32} fill="#ffffff" style={{ marginLeft: "4px" }} />
              </button>

              <div>
                <h3
                  style={{
                    color: "#f6f5f0",
                    fontSize: "1.3rem",
                    fontWeight: 700,
                    margin: "0 0 0.35rem 0",
                  }}
                >
                  Demostración del Flujo Completo: Ganadería + Agricultura +
                  Galpón
                </h3>
                <p style={{ color: "#a3bfb0", fontSize: "0.9rem", margin: 0 }}>
                  Hacé clic para iniciar el recorrido interactivo o probá la
                  aplicación en vivo
                </p>
              </div>
            </div>
          ) : (
            <div
              style={{
                padding: "2rem",
                backgroundColor: "#1a2e1f",
                color: "#f6f5f0",
              }}
            >
              <div
                style={{
                  display: "flex",
                  justifyContent: "space-between",
                  alignItems: "center",
                  marginBottom: "1.25rem",
                  flexWrap: "wrap",
                  gap: "0.75rem",
                }}
              >
                <span
                  style={{
                    fontWeight: 700,
                    color: "#8fb99a",
                    fontSize: "0.9rem",
                  }}
                >
                  RECORRIDO INTERACTIVO EN VIVO — PASO A PASO
                </span>
                <button
                  onClick={() => setVideoPlaying(false)}
                  style={{
                    backgroundColor: "transparent",
                    border: "1px solid #356844",
                    color: "#e8f0ea",
                    padding: "0.35rem 0.85rem",
                    borderRadius: "6px",
                    cursor: "pointer",
                    fontSize: "0.8rem",
                  }}
                >
                  Cerrar vista
                </button>
              </div>

              <div
                style={{
                  display: "grid",
                  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
                  gap: "1rem",
                  marginBottom: "1.5rem",
                }}
              >
                {[
                  {
                    step: "01. Alta y Pesaje",
                    desc: "Ingresás la caravana y el peso. El sistema registra el historial y calcula automáticamente la GDPV frente al pesaje anterior.",
                  },
                  {
                    step: "02. Rotación de Potreros",
                    desc: "Mudás tropas entre potreros y el tablero actualiza la carga animal en Equivalentes Vaca (EV/ha) al instante.",
                  },
                  {
                    step: "03. Labor Agrícola + Stock",
                    desc: "Cargás una pulverización o siembra en un lote; el galpón descuenta los litros/bolsas y actualiza el Margen Bruto.",
                  },
                ].map((s, idx) => (
                  <div
                    key={idx}
                    style={{
                      backgroundColor: "#132116",
                      border: "1px solid #2d4c35",
                      borderRadius: "10px",
                      padding: "1.15rem",
                    }}
                  >
                    <div
                      style={{
                        color: "#c87d32",
                        fontWeight: 800,
                        fontSize: "0.85rem",
                        marginBottom: "0.4rem",
                      }}
                    >
                      {s.step}
                    </div>
                    <p
                      style={{
                        color: "#dce6df",
                        fontSize: "0.88rem",
                        lineHeight: 1.5,
                        margin: 0,
                      }}
                    >
                      {s.desc}
                    </p>
                  </div>
                ))}
              </div>

              <div style={{ textAlign: "center" }}>
                <Link
                  to="/potreros"
                  className="promo-btn-amber"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    padding: "0.7rem 1.4rem",
                    borderRadius: "8px",
                    fontWeight: 700,
                    fontSize: "0.9rem",
                    textDecoration: "none",
                  }}
                >
                  <span>Abrir el Sistema Ahora</span>
                  <ArrowRight size={16} />
                </Link>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ================= D. FUNCIONALIDADES PRINCIPALES ================= */}
      <section
        id="modulos"
        style={{
          backgroundColor: "#ffffff",
          borderTop: "1px solid #e2e0d8",
          borderBottom: "1px solid #e2e0d8",
          padding: "4.5rem 1.5rem",
        }}
      >
        <div style={{ maxWidth: "1140px", margin: "0 auto" }}>
          <div style={{ maxWidth: "680px", marginBottom: "2.75rem" }}>
            <span
              style={{
                fontSize: "0.78rem",
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "#356844",
              }}
            >
              Funcionalidades reales
            </span>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(2rem, 3.5vw, 2.75rem)",
                fontWeight: 400,
                color: "#132116",
                margin: "0.35rem 0 0.75rem 0",
              }}
            >
              Cuatro módulos integrados para operar todo el establecimiento
            </h2>
          </div>

          <div
            style={{
              display: "grid",
              gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))",
              gap: "1.35rem",
            }}
          >
            {[
              {
                icon: Beef,
                title: "Ganadería y Trazabilidad",
                desc: "Ficha individual por caravana visual o electrónica (ISO 11784/11785), mudanzas de potrero, control de carga (EV/ha) y curva de evolución de peso.",
                benefit:
                  "Detectá a tiempo tropas estancadas y proyectá fechas reales de salida a venta.",
              },
              {
                icon: Sprout,
                title: "Agricultura y Márgenes",
                desc: "Gestión de lotes y campañas (Soja, Maíz, Trigo, Girasol, Sorgo). Registro de labores de siembra, fertilización, pulverización y cosecha.",
                benefit:
                  "Conocé el costo por hectárea y el Margen Bruto (USD/ha) antes de cosechar.",
              },
              {
                icon: Package,
                title: "Galpón e Inventario Vivo",
                desc: "Control de stock valorizado de semillas, fitosanitarios, veterinaria y combustible con alertas automáticas de reposición mínima.",
                benefit:
                  "Cada labor agrícola descuenta exactamente los insumos aplicados sin errores manuales.",
              },
              {
                icon: Calculator,
                title: "16 Calculadoras Zootécnicas",
                desc: "Simuladores oficiales de raciones (Cuadrado de Pearson), franjas de pastoreo rotativo, estrés hídrico por calor, carencias sanitarias y margen de invernada.",
                benefit:
                  "Tomá decisiones nutricionales y económicas respaldadas por números en el potrero.",
              },
            ].map((mod, idx) => {
              const Icon = mod.icon;
              return (
                <div
                  key={idx}
                  className="promo-card-hover"
                  style={{
                    backgroundColor: "#f6f5f0",
                    border: "1px solid #e2e0d8",
                    borderRadius: "14px",
                    padding: "1.5rem",
                    display: "flex",
                    flexDirection: "column",
                    justifyContent: "space-between",
                    gap: "1rem",
                  }}
                >
                  <div>
                    <div
                      style={{
                        width: "42px",
                        height: "42px",
                        borderRadius: "10px",
                        backgroundColor: "#132116",
                        color: "#e8f0ea",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        marginBottom: "1rem",
                      }}
                    >
                      <Icon size={20} />
                    </div>
                    <h3
                      style={{
                        fontSize: "1.1rem",
                        fontWeight: 800,
                        color: "#132116",
                        margin: "0 0 0.5rem 0",
                      }}
                    >
                      {mod.title}
                    </h3>
                    <p
                      style={{
                        fontSize: "0.9rem",
                        color: "#5a665d",
                        lineHeight: 1.55,
                        margin: 0,
                      }}
                    >
                      {mod.desc}
                    </p>
                  </div>

                  <div
                    style={{
                      paddingTop: "0.85rem",
                      borderTop: "1px solid #e2e0d8",
                      fontSize: "0.83rem",
                      fontWeight: 700,
                      color: "#243e2b",
                    }}
                  >
                    Beneficio:{" "}
                    <span style={{ fontWeight: 500, color: "#5a665d" }}>
                      {mod.benefit}
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================= NUEVA SECCIÓN DESTACADA: CHATBOT IA EN WHATSAPP ================= */}
      <section
        id="chatbot-ia"
        style={{
          maxWidth: "1140px",
          margin: "0 auto",
          padding: "4.5rem 1.5rem 1.5rem",
        }}
      >
        <div
          style={{
            backgroundColor: "#132116",
            borderRadius: "22px",
            padding: "2.75rem 2rem",
            border: "1px solid #243e2b",
            boxShadow: "0 24px 48px -12px rgba(19, 33, 22, 0.25)",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(320px, 1fr))",
            gap: "2.5rem",
            alignItems: "center",
            color: "#f6f5f0",
          }}
        >
          {/* Columna Izquierda: Propuesta de Valor del Chatbot */}
          <div>
            <div
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.45rem",
                padding: "0.35rem 0.85rem",
                borderRadius: "999px",
                backgroundColor: "#1a2e1f",
                border: "1px solid #356844",
                color: "#8fb99a",
                fontSize: "0.75rem",
                fontWeight: 700,
                marginBottom: "1rem",
              }}
            >
              <Sparkles size={14} color="#c87d32" />
              <span>EXTENSIÓN INTELIGENTE OPCIONAL • WHATSAPP IA</span>
            </div>

            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(2rem, 3.6vw, 2.75rem)",
                fontWeight: 400,
                color: "#f6f5f0",
                margin: "0 0 0.85rem 0",
                lineHeight: 1.1,
              }}
            >
              Tu campo también responde por{" "}
              <span style={{ fontStyle: "italic", color: "#68b07d" }}>
                WhatsApp
              </span>
            </h2>

            <p
              style={{
                color: "#c5d1c8",
                fontSize: "0.96rem",
                lineHeight: 1.6,
                margin: "0 0 1.5rem 0",
              }}
            >
              Si el cliente lo desea, integramos un Asistente con Inteligencia
              Artificial conectado directamente a su base de datos. Operá desde
              el tractor, la camioneta o la manga sin abrir aplicaciones ni
              formularios:
            </p>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.85rem",
                marginBottom: "1.75rem",
              }}
            >
              {[
                {
                  title: "Consulta rápida de hacienda:",
                  desc: "Pesajes, ganancias diarias (GDPV) y ubicación por caravana o potrero.",
                },
                {
                  title: "Control de galpón e insumos:",
                  desc: "Stock disponible, alertas de faltantes y registro de consumos por voz o texto.",
                },
                {
                  title: "Registro de labores y movimientos:",
                  desc: "Carga ágil de fumigaciones, siembras o mudanzas de potrero desde el campo.",
                },
                {
                  title: "Simulación zootécnica y económica:",
                  desc: "Cálculo inmediato de raciones, franjas de pastoreo y márgenes brutos.",
                },
                {
                  title: "Alertas sanitarias y climáticas:",
                  desc: "Avisos de vencimiento de carencias veterinarias y demanda de agua por estrés térmico.",
                },
              ].map((feat, idx) => (
                <div
                  key={idx}
                  style={{
                    display: "flex",
                    gap: "0.65rem",
                    alignItems: "flex-start",
                  }}
                >
                  <CheckCircle2
                    size={18}
                    color="#68b07d"
                    style={{ flexShrink: 0, marginTop: "3px" }}
                  />
                  <div
                    style={{
                      fontSize: "0.9rem",
                      lineHeight: 1.45,
                      color: "#dce6df",
                    }}
                  >
                    <strong style={{ color: "#ffffff" }}>{feat.title}</strong>{" "}
                    {feat.desc}
                  </div>
                </div>
              ))}
            </div>

            <a
              href={buildWhatsAppUrl(
                "Hola Martín, me interesa conocer cómo funciona el Chatbot IA de WhatsApp integrado con Agro Gestión.",
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="promo-btn-amber"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.55rem",
                padding: "0.8rem 1.35rem",
                borderRadius: "10px",
                fontWeight: 700,
                fontSize: "0.92rem",
                textDecoration: "none",
              }}
            >
              <MessageSquare size={18} />
              <span>Consultar por el Asistente WhatsApp</span>
            </a>
          </div>

          {/* Columna Derecha: Mockup Realista de Chat de WhatsApp */}
          <div
            style={{
              backgroundColor: "#efeae2",
              borderRadius: "18px",
              overflow: "hidden",
              border: "3px solid #243e2b",
              boxShadow: "0 20px 35px rgba(0,0,0,0.35)",
              color: "#18221b",
            }}
          >
            {/* Header estilo WhatsApp */}
            <div
              style={{
                backgroundColor: "#1a2e1f",
                color: "#f6f5f0",
                padding: "0.85rem 1.1rem",
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.65rem",
                }}
              >
                <div
                  style={{
                    width: "36px",
                    height: "36px",
                    borderRadius: "50%",
                    backgroundColor: "#356844",
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                  }}
                >
                  <Bot size={20} color="#ffffff" />
                </div>
                <div>
                  <div style={{ fontWeight: 700, fontSize: "0.92rem" }}>
                    Agro Gestión IA
                  </div>
                  <div style={{ fontSize: "0.72rem", color: "#8fb99a" }}>
                    En línea • Conectado a El Ombú
                  </div>
                </div>
              </div>
              <span
                style={{
                  fontSize: "0.68rem",
                  backgroundColor: "#243e2b",
                  padding: "0.2rem 0.5rem",
                  borderRadius: "4px",
                  color: "#c5d1c8",
                }}
              >
                Bot Oficial
              </span>
            </div>

            {/* Burbujas de conversación */}
            <div
              style={{
                padding: "1.15rem",
                display: "flex",
                flexDirection: "column",
                gap: "0.8rem",
                fontSize: "0.84rem",
              }}
            >
              {/* Mensaje Usuario 1 */}
              <div
                style={{
                  alignSelf: "flex-end",
                  backgroundColor: "#dcf8c6",
                  padding: "0.65rem 0.85rem",
                  borderRadius: "12px 12px 2px 12px",
                  maxWidth: "85%",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
                }}
              >
                ¿Cómo viene la caravana 982000412345678 y cuánto glifosato queda
                en el galpón?
                <div
                  style={{
                    fontSize: "0.66rem",
                    color: "#5a665d",
                    textAlign: "right",
                    marginTop: "2px",
                  }}
                >
                  10:14 ✓✓
                </div>
              </div>

              {/* Respuesta Bot 1 */}
              <div
                style={{
                  alignSelf: "flex-start",
                  backgroundColor: "#ffffff",
                  padding: "0.75rem 0.9rem",
                  borderRadius: "12px 12px 12px 2px",
                  maxWidth: "90%",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
                  lineHeight: 1.45,
                }}
              >
                <div
                  style={{
                    fontWeight: 700,
                    color: "#132116",
                    marginBottom: "0.25rem",
                  }}
                >
                  🐄 Caravana 982000412345678
                </div>
                • Potrero: <strong>El Bajo</strong>
                <br />• Último peso: <strong>286.5 kg</strong> (GDPV:{" "}
                <strong>890 g/día</strong>)
                <br />• Estimado a faena: <strong>60 días</strong>
                <div
                  style={{
                    fontWeight: 700,
                    color: "#132116",
                    marginTop: "0.45rem",
                    marginBottom: "0.15rem",
                  }}
                >
                  📦 Galpón de Insumos
                </div>
                • Glifosato 66%: <strong>650 litros disponibles</strong>.
                <div
                  style={{
                    fontSize: "0.66rem",
                    color: "#5a665d",
                    textAlign: "right",
                    marginTop: "2px",
                  }}
                >
                  10:14
                </div>
              </div>

              {/* Mensaje Usuario 2 (Audio/Texto desde tractor) */}
              <div
                style={{
                  alignSelf: "flex-end",
                  backgroundColor: "#dcf8c6",
                  padding: "0.65rem 0.85rem",
                  borderRadius: "12px 12px 2px 12px",
                  maxWidth: "85%",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
                  display: "flex",
                  alignItems: "center",
                  gap: "0.45rem",
                }}
              >
                <Mic size={15} color="#356844" />
                <span>
                  “Anotá pulverización en Lote 1 con 2 L/ha de Glifosato”
                </span>
              </div>

              {/* Respuesta Bot 2 */}
              <div
                style={{
                  alignSelf: "flex-start",
                  backgroundColor: "#ffffff",
                  padding: "0.65rem 0.85rem",
                  borderRadius: "12px 12px 12px 2px",
                  maxWidth: "90%",
                  boxShadow: "0 1px 2px rgba(0,0,0,0.08)",
                  lineHeight: 1.4,
                }}
              >
                ✅ <strong>Labor registrada en Lote 1 (75 ha).</strong>
                <br />
                Se descontaron <strong>150 L</strong> del galpón (Nuevo saldo:
                500 L) y se actualizó el Margen Bruto.
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ================= E. BENEFICIOS CONCRETOS ================= */}
      <section
        style={{
          maxWidth: "1140px",
          margin: "0 auto",
          padding: "4.5rem 1.5rem",
        }}
      >
        <div
          style={{
            textAlign: "center",
            maxWidth: "660px",
            margin: "0 auto 2.75rem",
          }}
        >
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(2rem, 3.5vw, 2.65rem)",
              fontWeight: 400,
              color: "#132116",
              margin: "0 0 0.6rem 0",
            }}
          >
            Qué gana el productor y su equipo técnico
          </h2>
          <p style={{ color: "#5a665d", fontSize: "0.96rem", margin: 0 }}>
            Impacto directo en la organización operativa y financiera de cada
            campaña.
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
            gap: "1.15rem",
          }}
        >
          {[
            {
              icon: Clock,
              title: "Ahorro de tiempo",
              desc: "Eliminá la doble carga de datos entre libretas de manga y planillas de oficina.",
            },
            {
              icon: ShieldCheck,
              title: "Reducción de errores",
              desc: "Cálculos automáticos de dosis, hectáreas y GDPV sin fórmulas rotas.",
            },
            {
              icon: Package,
              title: "Control de galpón",
              desc: "Trazabilidad exacta de cada insumo ingresado y consumido por lote.",
            },
            {
              icon: TrendingUp,
              title: "Decisiones a tiempo",
              desc: "Indicadores económicos y productivos disponibles antes del cierre de ciclo.",
            },
            {
              icon: Smartphone,
              title: "Acceso centralizado",
              desc: "Toda la información del establecimiento disponible desde la web o WhatsApp.",
            },
          ].map((ben, idx) => {
            const Icon = ben.icon;
            return (
              <div
                key={idx}
                style={{
                  backgroundColor: "#ffffff",
                  border: "1px solid #e2e0d8",
                  borderRadius: "12px",
                  padding: "1.35rem",
                }}
              >
                <Icon
                  size={22}
                  color="#356844"
                  style={{ marginBottom: "0.75rem" }}
                />
                <h3
                  style={{
                    fontSize: "0.98rem",
                    fontWeight: 800,
                    color: "#132116",
                    margin: "0 0 0.35rem 0",
                  }}
                >
                  {ben.title}
                </h3>
                <p
                  style={{
                    fontSize: "0.86rem",
                    color: "#5a665d",
                    lineHeight: 1.5,
                    margin: 0,
                  }}
                >
                  {ben.desc}
                </p>
              </div>
            );
          })}
        </div>
      </section>

      {/* ================= F. EXPERIENCIA VISUAL DEL PRODUCTO ================= */}
      <section
        id="experiencia"
        style={{
          backgroundColor: "#132116",
          color: "#f6f5f0",
          padding: "4.5rem 1.5rem",
        }}
      >
        <div style={{ maxWidth: "1140px", margin: "0 auto" }}>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              alignItems: "flex-end",
              flexWrap: "wrap",
              gap: "1.5rem",
              marginBottom: "2.25rem",
            }}
          >
            <div>
              <span
                style={{
                  fontSize: "0.78rem",
                  fontWeight: 800,
                  textTransform: "uppercase",
                  letterSpacing: "0.08em",
                  color: "#c87d32",
                }}
              >
                Experiencia de uso
              </span>
              <h2
                style={{
                  fontFamily: "var(--font-display)",
                  fontSize: "clamp(2rem, 3.5vw, 2.75rem)",
                  fontWeight: 400,
                  color: "#f6f5f0",
                  margin: "0.35rem 0 0 0",
                }}
              >
                Explorá las vistas reales del sistema
              </h2>
            </div>

            {/* Selector de vistas */}
            <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
              {[
                { id: "ganaderia", label: "Hacienda & Balanza" },
                { id: "agricultura", label: "Lotes & Margen" },
                { id: "calculadoras", label: "Modelado Zootécnico" },
                { id: "movil", label: "Vista Celular" },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveMockupTab(tab.id)}
                  style={{
                    padding: "0.55rem 1rem",
                    borderRadius: "8px",
                    border: "1px solid #2d4c35",
                    backgroundColor:
                      activeMockupTab === tab.id ? "#e8f0ea" : "#1a2e1f",
                    color: activeMockupTab === tab.id ? "#132116" : "#c5d1c8",
                    fontWeight: 700,
                    fontSize: "0.84rem",
                    cursor: "pointer",
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Contenedor visual de la vista seleccionada */}
          <div
            style={{
              backgroundColor: "#f6f5f0",
              color: "#18221b",
              borderRadius: "16px",
              padding: "1.75rem",
              border: "1px solid #2d4c35",
            }}
          >
            {activeMockupTab === "ganaderia" && (
              <div>
                <div
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    marginBottom: "1rem",
                    flexWrap: "wrap",
                    gap: "0.5rem",
                  }}
                >
                  <div>
                    <h3
                      style={{
                        margin: 0,
                        fontSize: "1.15rem",
                        fontWeight: 800,
                        color: "#132116",
                      }}
                    >
                      Ficha Individual & Evolución de Peso (Módulo 06)
                    </h3>
                    <p
                      style={{
                        margin: 0,
                        fontSize: "0.85rem",
                        color: "#5a665d",
                      }}
                    >
                      Caravana RFID: 982000412345678 • Potrero 1 - El Bajo
                    </p>
                  </div>
                  <span
                    style={{
                      backgroundColor: "#e8f0ea",
                      color: "#243e2b",
                      padding: "0.3rem 0.75rem",
                      borderRadius: "6px",
                      fontWeight: 700,
                      fontSize: "0.8rem",
                    }}
                  >
                    Ritmo óptimo de engorde
                  </span>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: "0.85rem",
                  }}
                >
                  <div className="metric-card">
                    <div className="metric-label">Último Peso</div>
                    <div className="metric-value">286.5 kg</div>
                    <div className="metric-sub">Objetivo faena: 340 kg</div>
                  </div>
                  <div className="metric-card">
                    <div className="metric-label">GDPV Real</div>
                    <div className="metric-value" style={{ color: "#356844" }}>
                      890 g/día
                    </div>
                    <div className="metric-sub">+40 g/día sobre meta</div>
                  </div>
                  <div className="metric-card">
                    <div className="metric-label">Días a Faena</div>
                    <div className="metric-value">60 días</div>
                    <div className="metric-sub">Proyección automática</div>
                  </div>
                </div>
              </div>
            )}

            {activeMockupTab === "agricultura" && (
              <div>
                <div style={{ marginBottom: "1rem" }}>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: "1.15rem",
                      fontWeight: 800,
                      color: "#132116",
                    }}
                  >
                    Control de Campaña Agrícola & Descuento de Insumos
                  </h3>
                  <p
                    style={{ margin: 0, fontSize: "0.85rem", color: "#5a665d" }}
                  >
                    Lote 1 - El Molino (75 ha) • Cultivo: Maíz Tardío
                  </p>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: "0.85rem",
                  }}
                >
                  <div className="metric-card">
                    <div className="metric-label">Costo Directo / ha</div>
                    <div className="metric-value">USD 410</div>
                    <div className="metric-sub">Semilla + Fitosanitarios</div>
                  </div>
                  <div className="metric-card">
                    <div className="metric-label">Rinde Esperado</div>
                    <div className="metric-value">8.2 tn/ha</div>
                    <div className="metric-sub">615 tn totales estimadas</div>
                  </div>
                  <div className="metric-card">
                    <div className="metric-label">Margen Bruto</div>
                    <div className="metric-value" style={{ color: "#356844" }}>
                      USD 656 /ha
                    </div>
                    <div className="metric-sub">
                      Actualizado tras cada labor
                    </div>
                  </div>
                </div>
              </div>
            )}

            {activeMockupTab === "calculadoras" && (
              <div>
                <div style={{ marginBottom: "1rem" }}>
                  <h3
                    style={{
                      margin: 0,
                      fontSize: "1.15rem",
                      fontWeight: 800,
                      color: "#132116",
                    }}
                  >
                    Simulador de Ración (Cuadrado de Pearson) y Franja Diaria
                  </h3>
                  <p
                    style={{ margin: 0, fontSize: "0.85rem", color: "#5a665d" }}
                  >
                    Balance proteico inmediato para 50 novillitos en recría
                  </p>
                </div>
                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
                    gap: "0.85rem",
                  }}
                >
                  <div className="metric-card">
                    <div className="metric-label">Concentrado / Cab</div>
                    <div className="metric-value" style={{ color: "#356844" }}>
                      4.42 kg/día
                    </div>
                    <div className="metric-sub">Tal cual por animal</div>
                  </div>
                  <div className="metric-card">
                    <div className="metric-label">Forraje Base</div>
                    <div className="metric-value">6.15 kg MS</div>
                    <div className="metric-sub">Materia seca diaria</div>
                  </div>
                  <div className="metric-card">
                    <div className="metric-label">Carga Mixer Lote</div>
                    <div className="metric-value">221 kg/día</div>
                    <div className="metric-sub">Total rodeo 50 cabezas</div>
                  </div>
                </div>
              </div>
            )}

            {activeMockupTab === "movil" && (
              <div
                style={{
                  maxWidth: "380px",
                  margin: "0 auto",
                  backgroundColor: "#ffffff",
                  border: "2px solid #132116",
                  borderRadius: "20px",
                  padding: "1.25rem",
                }}
              >
                <div
                  style={{
                    fontSize: "0.72rem",
                    fontWeight: 800,
                    color: "#356844",
                    marginBottom: "0.35rem",
                  }}
                >
                  INTERFAZ MÓVIL RESPONSIVE
                </div>
                <h4
                  style={{
                    margin: "0 0 0.75rem 0",
                    fontSize: "1rem",
                    color: "#132116",
                  }}
                >
                  Carga Rápida en Manga o Lote
                </h4>
                <p
                  style={{
                    fontSize: "0.84rem",
                    color: "#5a665d",
                    marginBottom: "0.85rem",
                  }}
                >
                  Registrá un pesaje manual, mudá animales de potrero o consultá
                  el stock disponible en el galpón directo desde el teléfono.
                </p>
                <div
                  style={{
                    backgroundColor: "#f6f5f0",
                    padding: "0.75rem",
                    borderRadius: "8px",
                    fontSize: "0.82rem",
                    fontWeight: 600,
                  }}
                >
                  ✓ Sincronización inmediata con la oficina central
                </div>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* ================= G. MODALIDADES Y PERSONALIZACIÓN ================= */}
      <section
        style={{
          maxWidth: "1140px",
          margin: "0 auto",
          padding: "4.5rem 1.5rem",
        }}
      >
        <div style={{ maxWidth: "680px", marginBottom: "2.5rem" }}>
          <span
            style={{
              fontSize: "0.78rem",
              fontWeight: 800,
              textTransform: "uppercase",
              letterSpacing: "0.08em",
              color: "#c87d32",
            }}
          >
            Implementación flexible
          </span>
          <h2
            style={{
              fontFamily: "var(--font-display)",
              fontSize: "clamp(2rem, 3.5vw, 2.75rem)",
              fontWeight: 400,
              color: "#132116",
              margin: "0.35rem 0 0.75rem 0",
            }}
          >
            Adaptado a cada establecimiento y escalable a futuro
          </h2>
          <p style={{ color: "#5a665d", fontSize: "0.98rem", margin: 0 }}>
            Cada empresa o productor cuenta con su entorno independiente con sus
            propios campos, potreros, categorías e inventario. Además, podés
            sumar módulos opcionales cuando los necesites:
          </p>
        </div>

        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(300px, 1fr))",
            gap: "1.35rem",
          }}
        >
          <div
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #e2e0d8",
              borderRadius: "14px",
              padding: "1.6rem",
            }}
          >
            <Building2
              size={24}
              color="#132116"
              style={{ marginBottom: "0.85rem" }}
            />
            <h3
              style={{
                fontSize: "1.08rem",
                fontWeight: 800,
                color: "#132116",
                margin: "0 0 0.5rem 0",
              }}
            >
              Entorno Multi-Establecimiento
            </h3>
            <p
              style={{
                fontSize: "0.9rem",
                color: "#5a665d",
                lineHeight: 1.55,
                margin: 0,
              }}
            >
              Ideal tanto para productores con varios campos como para
              ingenieros agrónomos y veterinarios que asesoran múltiples
              clientes desde un único panel independiente.
            </p>
          </div>

          <div
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #e2e0d8",
              borderRadius: "14px",
              padding: "1.6rem",
            }}
          >
            <MessageSquare
              size={24}
              color="#356844"
              style={{ marginBottom: "0.85rem" }}
            />
            <h3
              style={{
                fontSize: "1.08rem",
                fontWeight: 800,
                color: "#132116",
                margin: "0 0 0.5rem 0",
              }}
            >
              Opcional: Chatbot IA en WhatsApp
            </h3>
            <p
              style={{
                fontSize: "0.9rem",
                color: "#5a665d",
                lineHeight: 1.55,
                margin: 0,
              }}
            >
              Consultá pesajes, stock de galpón o registrá movimientos y labores
              conversando por WhatsApp, sin necesidad de abrir aplicaciones
              adicionales en el campo.
            </p>
          </div>

          <div
            style={{
              backgroundColor: "#ffffff",
              border: "1px solid #e2e0d8",
              borderRadius: "14px",
              padding: "1.6rem",
            }}
          >
            <Cpu
              size={24}
              color="#c87d32"
              style={{ marginBottom: "0.85rem" }}
            />
            <h3
              style={{
                fontSize: "1.08rem",
                fontWeight: 800,
                color: "#132116",
                margin: "0 0 0.5rem 0",
              }}
            >
              Opcional: Automatización de Manga IoT
            </h3>
            <p
              style={{
                fontSize: "0.9rem",
                color: "#5a665d",
                lineHeight: 1.55,
                margin: 0,
              }}
            >
              Posibilidad de integrar balanza electrónica y lector de caravanas
              RFID (134.2 kHz) con guardado sin internet y sincronización
              automática al detectar señal Wi-Fi.
            </p>
          </div>
        </div>
      </section>

      {/* ================= H. PREGUNTAS FRECUENTES ================= */}
      <section
        id="faq"
        style={{
          backgroundColor: "#ffffff",
          borderTop: "1px solid #e2e0d8",
          borderBottom: "1px solid #e2e0d8",
          padding: "4.5rem 1.5rem",
        }}
      >
        <div style={{ maxWidth: "840px", margin: "0 auto" }}>
          <div style={{ textAlign: "center", marginBottom: "2.5rem" }}>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(2rem, 3.5vw, 2.65rem)",
                fontWeight: 400,
                color: "#132116",
                margin: "0 0 0.5rem 0",
              }}
            >
              Preguntas frecuentes
            </h2>
            <p style={{ color: "#5a665d", fontSize: "0.95rem", margin: 0 }}>
              Todo lo que necesitás saber antes de implementar Agro Gestión en
              tu campo.
            </p>
          </div>

          <div
            style={{ display: "flex", flexDirection: "column", gap: "0.75rem" }}
          >
            {faqs.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={idx}
                  style={{
                    border: "1px solid #e2e0d8",
                    borderRadius: "12px",
                    backgroundColor: isOpen ? "#f6f5f0" : "#ffffff",
                    overflow: "hidden",
                  }}
                >
                  <button
                    onClick={() => setOpenFaq(isOpen ? -1 : idx)}
                    style={{
                      width: "100%",
                      padding: "1.1rem 1.25rem",
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: "1rem",
                      background: "transparent",
                      border: "none",
                      textAlign: "left",
                      fontSize: "0.98rem",
                      fontWeight: 700,
                      color: "#132116",
                      cursor: "pointer",
                    }}
                  >
                    <span>{faq.q}</span>
                    <ChevronDown
                      size={18}
                      style={{
                        transform: isOpen ? "rotate(180deg)" : "rotate(0deg)",
                        transition: "transform 0.2s ease",
                        flexShrink: 0,
                      }}
                    />
                  </button>
                  {isOpen && (
                    <div
                      style={{
                        padding: "0 1.25rem 1.15rem 1.25rem",
                        fontSize: "0.92rem",
                        color: "#5a665d",
                        lineHeight: 1.6,
                      }}
                    >
                      {faq.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ================= I. CTA FINAL & FORMULARIO DE CONVERSIÓN ================= */}
      <section
        id="solicitar-demo"
        style={{
          maxWidth: "1140px",
          margin: "0 auto",
          padding: "4.5rem 1.5rem",
        }}
      >
        <div
          style={{
            backgroundColor: "#132116",
            borderRadius: "20px",
            padding: "3rem 2rem",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(310px, 1fr))",
            gap: "2.5rem",
            alignItems: "center",
            color: "#f6f5f0",
          }}
        >
          <div>
            <span
              style={{
                fontSize: "0.78rem",
                fontWeight: 800,
                textTransform: "uppercase",
                letterSpacing: "0.08em",
                color: "#c87d32",
              }}
            >
              Comenzá hoy mismo
            </span>
            <h2
              style={{
                fontFamily: "var(--font-display)",
                fontSize: "clamp(2rem, 3.5vw, 2.75rem)",
                fontWeight: 400,
                color: "#f6f5f0",
                margin: "0.4rem 0 1rem 0",
                lineHeight: 1.12,
              }}
            >
              Ordená tus números y tomá el control de tu establecimiento
            </h2>
            <p
              style={{
                color: "#c5d1c8",
                fontSize: "0.96rem",
                lineHeight: 1.6,
                margin: "0 0 1.75rem 0",
              }}
            >
              Coordiná una demostración en vivo sin compromiso o escribinos
              directo por WhatsApp. Te mostramos cómo adaptar Agro Gestión (y su
              Asistente IA) a tu esquema productivo.
            </p>

            <a
              href={buildWhatsAppUrl(
                "Hola Martín, me interesa conocer más sobre Agro Gestión y coordinar una demostración.",
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="promo-btn-amber"
              style={{
                display: "inline-flex",
                alignItems: "center",
                gap: "0.6rem",
                padding: "0.85rem 1.4rem",
                borderRadius: "10px",
                fontWeight: 700,
                fontSize: "0.95rem",
                textDecoration: "none",
              }}
            >
              <MessageSquare size={18} />
              <span>Hablar por WhatsApp (+54 9 11 7685-0348)</span>
            </a>
          </div>

          {/* Formulario sencillo y validado */}
          <div
            style={{
              backgroundColor: "#f6f5f0",
              color: "#18221b",
              borderRadius: "14px",
              padding: "1.75rem",
            }}
          >
            {formSubmitted ? (
              <div style={{ textAlign: "center", padding: "1.5rem 0.5rem" }}>
                <CheckCircle2
                  size={44}
                  color="#356844"
                  style={{ marginBottom: "0.75rem" }}
                />
                <h3
                  style={{
                    margin: "0 0 0.5rem 0",
                    fontSize: "1.2rem",
                    fontWeight: 800,
                    color: "#132116",
                  }}
                >
                  ¡Solicitud recibida, {formData.nombre}!
                </h3>
                <p
                  style={{
                    fontSize: "0.9rem",
                    color: "#5a665d",
                    marginBottom: "1.25rem",
                    lineHeight: 1.5,
                  }}
                >
                  Nos pondremos en contacto a la brevedad al{" "}
                  <strong>{formData.telefono}</strong> para coordinar la
                  demostración personalizada.
                </p>
                <a
                  href={buildWhatsAppUrl(
                    `Hola Martín, acabo de completar el formulario por Agro Gestión. Soy ${formData.nombre} (${formData.establecimiento || "Establecimiento"}), actividad: ${formData.actividad}.`,
                  )}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="promo-btn-primary"
                  style={{
                    display: "inline-flex",
                    alignItems: "center",
                    gap: "0.5rem",
                    padding: "0.7rem 1.2rem",
                    borderRadius: "8px",
                    fontWeight: 700,
                    fontSize: "0.88rem",
                    textDecoration: "none",
                  }}
                >
                  <span>Acelerar por WhatsApp</span>
                  <ArrowRight size={16} />
                </a>
              </div>
            ) : (
              <form
                onSubmit={handleFormSubmit}
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: "0.85rem",
                }}
              >
                <h3
                  style={{
                    margin: "0 0 0.25rem 0",
                    fontSize: "1.1rem",
                    fontWeight: 800,
                    color: "#132116",
                  }}
                >
                  Solicitar una demostración
                </h3>

                {formError && (
                  <div
                    style={{
                      backgroundColor: "#fef2f2",
                      border: "1px solid #fecaca",
                      color: "#b91c1c",
                      padding: "0.55rem 0.75rem",
                      borderRadius: "8px",
                      fontSize: "0.82rem",
                      fontWeight: 600,
                    }}
                  >
                    {formError}
                  </div>
                )}

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      marginBottom: "0.25rem",
                    }}
                  >
                    Nombre y Apellido *
                  </label>
                  <input
                    type="text"
                    placeholder="Ej. Juan Pérez"
                    value={formData.nombre}
                    onChange={(e) =>
                      setFormData({ ...formData, nombre: e.target.value })
                    }
                    style={{
                      width: "100%",
                      padding: "0.6rem 0.75rem",
                      fontSize: "0.9rem",
                    }}
                  />
                </div>

                <div
                  style={{
                    display: "grid",
                    gridTemplateColumns: "1fr 1fr",
                    gap: "0.65rem",
                  }}
                >
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        fontWeight: 700,
                        marginBottom: "0.25rem",
                      }}
                    >
                      Teléfono / WhatsApp *
                    </label>
                    <input
                      type="tel"
                      placeholder="Ej. 11 5555-4444"
                      value={formData.telefono}
                      onChange={(e) =>
                        setFormData({ ...formData, telefono: e.target.value })
                      }
                      style={{
                        width: "100%",
                        padding: "0.6rem 0.75rem",
                        fontSize: "0.9rem",
                      }}
                    />
                  </div>
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: "0.8rem",
                        fontWeight: 700,
                        marginBottom: "0.25rem",
                      }}
                    >
                      Campo / Empresa
                    </label>
                    <input
                      type="text"
                      placeholder="Ej. Estancia El Ombú"
                      value={formData.establecimiento}
                      onChange={(e) =>
                        setFormData({
                          ...formData,
                          establecimiento: e.target.value,
                        })
                      }
                      style={{
                        width: "100%",
                        padding: "0.6rem 0.75rem",
                        fontSize: "0.9rem",
                      }}
                    />
                  </div>
                </div>

                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: "0.8rem",
                      fontWeight: 700,
                      marginBottom: "0.25rem",
                    }}
                  >
                    Actividad principal
                  </label>
                  <select
                    value={formData.actividad}
                    onChange={(e) =>
                      setFormData({ ...formData, actividad: e.target.value })
                    }
                    style={{
                      width: "100%",
                      padding: "0.6rem 0.75rem",
                      fontSize: "0.9rem",
                    }}
                  >
                    <option value="Mixto (Ganadería y Agricultura)">
                      Mixto (Ganadería y Agricultura)
                    </option>
                    <option value="Ganadería (Cría / Recría / Invernada)">
                      Ganadería (Cría / Recría / Invernada)
                    </option>
                    <option value="Agricultura Extensiva">
                      Agricultura Extensiva
                    </option>
                    <option value="Asesoramiento Técnico Multi-Campo">
                      Asesoramiento Técnico Multi-Campo
                    </option>
                  </select>
                </div>

                <button
                  type="submit"
                  className="promo-btn-primary"
                  style={{
                    marginTop: "0.35rem",
                    padding: "0.75rem",
                    borderRadius: "8px",
                    fontWeight: 700,
                    fontSize: "0.92rem",
                    cursor: "pointer",
                    display: "inline-flex",
                    alignItems: "center",
                    justifyContent: "center",
                    gap: "0.5rem",
                  }}
                >
                  <Send size={16} />
                  <span>Enviar solicitud de demo</span>
                </button>
              </form>
            )}
          </div>
        </div>
      </section>

      {/* ================= J. FOOTER COMERCIAL MB SOFTWARE ================= */}
      <footer
        style={{
          backgroundColor: "#0e1911",
          color: "#a3bfb0",
          padding: "3rem 1.5rem 2rem",
          borderTop: "1px solid #243e2b",
        }}
      >
        <div
          style={{
            maxWidth: "1140px",
            margin: "0 auto",
            display: "grid",
            gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
            gap: "2rem",
            paddingBottom: "2rem",
            borderBottom: "1px solid #1f3324",
          }}
        >
          <div>
            <BrandLogo variant="light" size="md" />
            <p
              style={{
                fontSize: "0.85rem",
                lineHeight: 1.6,
                marginTop: "0.85rem",
                color: "#8ca394",
              }}
            >
              Plataforma modular de gestión agropecuaria diseñada para conectar
              la operación diaria del campo con decisiones económicas claras.
            </p>
          </div>

          <div>
            <h4
              style={{
                color: "#f6f5f0",
                fontSize: "0.9rem",
                fontWeight: 700,
                margin: "0 0 0.75rem 0",
              }}
            >
              Contacto Comercial
            </h4>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.55rem",
                fontSize: "0.85rem",
              }}
            >
              <a
                href={buildWhatsAppUrl(
                  "Hola Martín, te consulto por Agro Gestión.",
                )}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: "#a3bfb0",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <Phone size={15} color="#68b07d" /> +54 9 11 7685-0348
              </a>
              <a
                href="mailto:birchenzmartin@gmail.com"
                style={{
                  color: "#a3bfb0",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <Mail size={15} color="#68b07d" /> birchenzmartin@gmail.com
              </a>
              <a
                href="https://instagram.com/birchenz_martin_"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: "#a3bfb0",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <svg
                  width="15"
                  height="15"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#68b07d"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
                  <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
                  <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
                </svg>
                @birchenz_martin_
              </a>
              <a
                href="https://mbsoftware.com.ar"
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  color: "#a3bfb0",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "0.5rem",
                }}
              >
                <Globe size={15} color="#68b07d" /> mbsoftware.com.ar
              </a>
            </div>
          </div>

          <div>
            <h4
              style={{
                color: "#f6f5f0",
                fontSize: "0.9rem",
                fontWeight: 700,
                margin: "0 0 0.75rem 0",
              }}
            >
              Accesos Rápidos
            </h4>
            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: "0.5rem",
                fontSize: "0.85rem",
              }}
            >
              <Link
                to="/potreros"
                style={{ color: "#a3bfb0", textDecoration: "none" }}
              >
                Ingresar al Sistema Operativo
              </Link>
              <a
                href="#modulos"
                style={{ color: "#a3bfb0", textDecoration: "none" }}
              >
                Módulos y Funcionalidades
              </a>
              <a
                href="#chatbot-ia"
                style={{ color: "#a3bfb0", textDecoration: "none" }}
              >
                Asistente IA en WhatsApp
              </a>
              <a
                href="#faq"
                style={{ color: "#a3bfb0", textDecoration: "none" }}
              >
                Preguntas Frecuentes
              </a>
              <a
                href="#solicitar-demo"
                style={{
                  color: "#c87d32",
                  textDecoration: "none",
                  fontWeight: 600,
                }}
              >
                Solicitar Demostración
              </a>
            </div>
          </div>
        </div>

        <div
          style={{
            maxWidth: "1140px",
            margin: "1.25rem auto 0",
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            flexWrap: "wrap",
            gap: "0.75rem",
            fontSize: "0.78rem",
            color: "#6b8273",
          }}
        >
          <span>
            © {new Date().getFullYear()} MB Software — Todos los derechos
            reservados.
          </span>
          <span>Agro Gestión • Soluciones Tecnológicas para el Agro</span>
        </div>
      </footer>
    </div>
  );
}
