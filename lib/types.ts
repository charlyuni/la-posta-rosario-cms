export type EstadoArticulo = "borrador" | "revision" | "publicado";
export type TipoFuente = "rss" | "oficial" | "api" | "portada";
export type PlataformaSocial = "twitter" | "instagram" | "facebook";

export interface SiteConfig {
  id: 1;
  nombre_portal: string;
  tagline: string;
  logo_url: string | null;
  favicon_url: string | null;
  color_tinta: string;
  color_papel: string;
  color_acento: string;
  color_acento2: string;
  color_urgente: string;
  email_contacto: string | null;
  telefono_whatsapp: string | null;
  direccion: string | null;
  redes_json: Record<string, string>;
  dominio: string | null;
  analytics_id: string | null;
  auto_publicar_ingesta: boolean;
  auto_publicar_redes: boolean;
  meta_verificacion_dominio: string | null;
  meta_pixel_id: string | null;
  whatsapp_alta_activa: boolean;
  razon_social: string | null;
  cuit: string | null;
  director_responsable: string | null;
  registro_dnda: string | null;
  actualizado_en: string;
}

export interface Category {
  id: string;
  nombre: string;
  slug: string;
  descripcion: string | null;
  color: string | null;
  orden: number;
  creado_en: string;
}

export interface Article {
  id: string;
  titulo: string;
  slug: string;
  bajada: string | null;
  cuerpo_html: string;
  imagen_portada: string | null;
  imagen_redes: string | null;
  credito_imagen: string | null;
  alt_imagen: string | null;
  categoria_id: string | null;
  barrio: string | null;
  autor: string;
  estado: EstadoArticulo;
  fuente_original_url: string | null;
  fuente_nombre: string | null;
  mostrar_fuente?: boolean | null;
  generado_por_ia: boolean;
  meta_title: string | null;
  meta_description: string | null;
  schema_jsonld: Record<string, unknown> | null;
  publicado_en: string | null;
  creado_en: string;
  actualizado_en: string;
}

export interface Source {
  id: string;
  nombre: string;
  tipo: TipoFuente;
  url: string;
  activo: boolean;
  confiabilidad: number;
  ultima_revision: string | null;
  creado_en: string;
}

export interface SocialPostLog {
  id: string;
  article_id: string;
  plataforma: PlataformaSocial;
  estado: "pendiente" | "publicado" | "error";
  post_id_externo: string | null;
  error: string | null;
  intentos: number;
  url_externo: string | null;
  creado_en: string;
}

export interface MetaConfig {
  id: 1;
  page_id: string | null;
  instagram_user_id: string | null;
  waba_id: string | null;
  whatsapp_phone_number_id: string | null;
  ad_account_id: string | null;
  publicar_facebook: boolean;
  publicar_instagram: boolean;
  hashtags: string;
  pauta_presupuesto_diario: number;
  pauta_dias: number;
  pauta_latitud: number;
  pauta_longitud: number;
  pauta_radio_km: number;
  pauta_edad_min: number;
  pauta_edad_max: number;
  categorias_politicas: string[];
  whatsapp_plantilla_default: string | null;
  whatsapp_idioma_default: string;
  actualizado_en: string;
}

export interface WhatsAppSubscriber {
  id: string;
  telefono: string;
  nombre: string | null;
  estado: "activo" | "baja";
  origen: "web" | "csv" | "whatsapp" | "manual";
  categorias: string[];
  consentimiento_texto: string;
  consentimiento_en: string;
  baja_en: string | null;
  ultimo_mensaje_entrante_en: string | null;
  creado_en: string;
}

export interface WhatsAppTemplate {
  id: string;
  wa_template_id: string | null;
  nombre: string;
  idioma: string;
  categoria: string;
  estado: string;
  componentes: unknown[];
  sincronizado_en: string;
}

export type EstadoBroadcast = "en_cola" | "enviando" | "completado" | "cancelado" | "error";

export interface WhatsAppBroadcast {
  id: string;
  article_id: string | null;
  titulo: string;
  plantilla_nombre: string;
  plantilla_idioma: string;
  parametros: Record<string, unknown>;
  categorias: string[];
  estado: EstadoBroadcast;
  error: string | null;
  total: number;
  creado_por: string | null;
  creado_en: string;
  iniciado_en: string | null;
  completado_en: string | null;
}

export interface BroadcastStats {
  broadcast_id: string;
  pendientes: number;
  enviados: number;
  entregados: number;
  leidos: number;
  fallidos: number;
}

export interface WhatsAppMessage {
  id: string;
  broadcast_id: string | null;
  subscriber_id: string | null;
  telefono: string;
  direccion: "saliente" | "entrante";
  wa_message_id: string | null;
  tipo: string;
  contenido: string | null;
  estado: "pendiente" | "procesando" | "enviado" | "entregado" | "leido" | "fallido" | "recibido";
  error: string | null;
  creado_en: string;
  actualizado_en: string;
}

export interface AdCampaign {
  id: string;
  article_id: string;
  fb_post_id: string;
  campaign_id: string | null;
  adset_id: string | null;
  creative_id: string | null;
  ad_id: string | null;
  presupuesto_diario: number;
  dias: number;
  inicio: string;
  fin: string;
  audiencia: { latitud: number; longitud: number; radio_km: number; edad_min: number; edad_max: number };
  es_politica: boolean;
  estado: "creando" | "pausada" | "activa" | "finalizada" | "error";
  error: string | null;
  metricas: {
    alcance: number;
    impresiones: number;
    clics: number;
    gasto: number;
    ctr: number;
    cpc: number;
    estado_entrega?: string;
  } | null;
  metricas_en: string | null;
  creado_por: string | null;
  creado_en: string;
}
