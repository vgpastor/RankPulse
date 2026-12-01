/**
 * Real answers captured in production (llm_answers, Oct 2026) for PatrolTech
 * prompts. Kept verbatim (non-breaking hyphen in "QR-Patrol", markdown
 * citation links with utm params) because those quirks are what naive
 * matching gets wrong.
 */
export const OPENAI_GB_GUARD_TOUR_SHORTLIST = `I pulled recent market info and reviews and put together a short, practical shortlist by use-case so you can pick what fits your security company best. Tell me your company size, monthly budget (or $/guard), and must-have features and I’ll narrow this down and show pricing estimates.

Top guard-tour / security-operations platforms (2026) — quick picks

- TrackTik — Best for enterprise / multi-site operations with full security-operations suite (scheduling, dispatch, guard tour, client portals). Strong analytics and integrations; quote-based pricing. ([trackforce.com](https://www.trackforce.com/tracktik-security-software/security-operations/guard-tour-system/?utm_source=openai))

- Silvertrac — Great for mid‑market teams focused on incident management + checkpoint tours (QR/NFC/GPS), with simple task workflows and strong property-level reporting. ([help.silvertracsoftware.com](https://help.silvertracsoftware.com/hc/en-us/articles/12694205795607-How-The-Checkpoints-Feature-Works?utm_source=openai))

- QR‑Patrol (QRPatrol) — Excellent if you want a checkpoint-first system (QR/NFC/beacons) with transparent tiered pricing; widely used by patrol teams. Good choice when you need low-cost per-month plans. ([qrpatrol.com](https://www.qrpatrol.com/?utm_source=openai))

- Novagems — Solid all‑around workforce/guard-management platform aimed at small→mid security companies: scheduling, GPS-verified tours, timecards and client reporting at competitive rates. ([g2.com](https://www.g2.com/products/novagems/reviews?qs=pros-and-cons&utm_source=openai))

- OfficerReports — Affordable, simple platform focused on reporting + GPS tour tracking; per‑site pricing makes it attractive for small/multi-site operators who want predictable monthly costs. ([dev.officerreports.com](https://dev.officerreports.com/pricing-plans1.html?utm_source=openai))

- guardtour.app (Patrol Tech) — Lightweight / low-cost (free tier available) guard-tour app good for small companies or teams that only need checkpoint verification + basic reporting. Useful as a no‑friction starter system. ([guardtour.app](https://guardtour.app/?utm_source=openai))

Short buying checklist (use when evaluating demos)
- Verification method: QR / NFC / BLE beacon / GPS or a hybrid? (some clients require physical tag scans)  
- Offline capability and automatic sync (important for poor cell coverage)  
- Lone‑worker / panic button and SOS workflows  
- Scheduling + payroll/invoicing integration (QuickBooks, ADP, etc.)  
- Client portal & report customization (DARs, photo evidence, time-stamped checkpoints)  
- Pricing model: per-guard, per-site, per-device, or flat fee — check add‑ons (tags, hardware, setup).  

If you want, I can:
- Narrow this to the top 2–3 for your company (tell me number of guards, # of sites, and budget), or
- Build a side‑by‑side comparison (features, pricing model, pros/cons) for 3 vendors you pick. Which would you like?`;

export const OPENAI_ES_COMPARATIVA_RONDAS = `(Puedo preparar una comparativa personalizada — primero necesito algunos datos. Verás abajo un resumen rápido de opciones y una propuesta de criterios para comparar; dime cuáles son tus prioridades y preparo una tabla detallada o un archivo descargable.)

Resumen rápido — opciones habituales y puntos fuertes (fuentes):
- TrackTik / Trackforce: plataforma completa de gestión de guardias y rondas, soporta NFC, QR, GPS y formularios en cada punto; tiene apps para iOS/Android y enfoque en integración con otros módulos de seguridad/operaciones. ([trackforce.com](https://www.trackforce.com/es/products/tracktik/security-guard-tour-system/?utm_source=openai))  
- Silvertrac (hoy integrado en el ecosistema Trackforce/TrackTik según comparativas) — conocido por enfoque en reportes en tiempo real y control de rondas para pymes/medianass; comparación entre Silvertrac y TrackTik disponible en sitios de análisis. ([softwareadvice.com](https://www.softwareadvice.com/cmms/silvertrac-software-profile/vs/tracktik/?utm_source=openai))  
- PatrolTech / “Software de rondas” (plataformas que publicitan plan gratuito y modo offline robusto): destacan precio transparente, soporte de QR/NFC/GPS y funcionalidades orientadas a auditoría y cumplimiento. ([softwarerondas.com](https://softwarerondas.com/?utm_source=openai))  
- GuardTour / QR-Patrol y alternativas “free forever”: opciones ligeras enfocadas en rondas con escaneo por QR y funcionalidades básicas gratuitas o freemium. Útiles para empezar rápido. ([guardtour.app](https://guardtour.app/?utm_source=openai))  
- Rankings y comparadores en español (resúmenes editorializados que usan rúbricas): pueden ayudar a filtrar candidatos antes de probar demos. Útiles para ver precios y una comparación inicial. ([comparadordecontrolrondas.com](https://comparadordecontrolrondas.com/top-5-software-rondas-2026?utm_source=openai))

Criterios sugeridos para la comparativa (elige los que te interesan o añade más):
- Modo offline y sincronización (crítico si hay zonas sin cobertura)  
- Métodos de marcaje: QR / NFC / BLE / GPS / iBeacons / lectores físicos  
- Registro de evidencias: fotos, firmas, audio, timestamps con firma digital  
- Alarmas y workflows: generación y asignación de incidencias, SLA, escalado  
- Informes y exportaciones (PDF/CSV/Excel / APIs)  
- Integraciones (CCTV, control de accesos, sistemas de ticketing, SIEM)  
- Cumplimiento y seguridad (RGPD, SOC 2, ISO 27001)  
- Modelo de precios (por punto, por agente, por usuario, suscripción anual)  
- Soporte y despliegue (implantación, formación, soporte 24/7, presencia local)  
- Idioma / localización y disponibilidad en España / LATAM / EE. UU.  
- Tamaño y complejidad objetivo (pequeñas instalaciones vs. grandes empresas multisede)

Qué puedo preparar ahora (elige una):
1) Tabla comparativa breve (3–6 proveedores) con los criterios que elijas.  
2) Comparativa extendida (10+ criterios, pros/contras, rango de precio estimado y recomendación según tu caso).  
3) Recomendación personalizada si me dices: número de vigilantes, número de puestos/puntos de control, si necesitas offline, idiomas/región, presupuesto aproximado y prioridad (precio, seguridad, facilidad de uso, integraciones).

¿Con cuál opción quieres que empiece y cuáles criterios son imprescindibles para ti?`;
