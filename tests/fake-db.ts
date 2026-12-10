// Cliente de Supabase en memoria, con lo justo que usa lib/ingesta/run.ts.
type Fila = Record<string, unknown>;

export class FakeDb {
  tablas: Record<string, Fila[]> = {};
  archivos: Record<string, Buffer> = {};
  storage = {
    from: (bucket: string) => ({
      upload: async (ruta: string, datos: Buffer) => {
        this.archivos[`${bucket}/${ruta}`] = datos;
        return { error: null };
      },
      getPublicUrl: (ruta: string) => ({ data: { publicUrl: `https://fake.supabase.co/storage/v1/object/public/${bucket}/${ruta}` } }),
    }),
    createBucket: async () => ({ error: null }),
  };
  from(t: string) {
    this.tablas[t] ??= [];
    return new Query(this, t);
  }
}

let n = 0;
const nuevoId = () => `id-${++n}`;

class Query implements PromiseLike<{ data: unknown; error: null }> {
  private filtros: ((f: Fila) => boolean)[] = [];
  private op: "select" | "update" | "insert" | "upsert" = "select";
  private payload: Fila | Fila[] | null = null;
  private opciones: { onConflict?: string; ignoreDuplicates?: boolean } = {};
  private modo: "many" | "single" | "maybe" = "many";
  private devolver = false;
  constructor(private db: FakeDb, private t: string) {}
  select() { this.devolver = true; return this; }
  eq(c: string, v: unknown) { this.filtros.push((f) => f[c] === v); return this; }
  in(c: string, vs: unknown[]) { this.filtros.push((f) => vs.includes(f[c])); return this; }
  gte(c: string, v: string) { this.filtros.push((f) => String(f[c] ?? "") >= v); return this; }
  update(p: Fila) { this.op = "update"; this.payload = p; return this; }
  insert(p: Fila | Fila[]) { this.op = "insert"; this.payload = p; return this; }
  upsert(p: Fila[], o: { onConflict?: string; ignoreDuplicates?: boolean }) { this.op = "upsert"; this.payload = p; this.opciones = o; return this; }
  single() { this.modo = "single"; return this; }
  maybeSingle() { this.modo = "maybe"; return this; }
  private ejecutar(): unknown {
    const filas = this.db.tablas[this.t];
    let res: Fila[];
    if (this.op === "update") {
      res = filas.filter((f) => this.filtros.every((fn) => fn(f)));
      for (const f of res) Object.assign(f, this.payload);
    } else if (this.op === "insert" || this.op === "upsert") {
      const lista = Array.isArray(this.payload) ? this.payload : [this.payload!];
      res = [];
      for (const p of lista) {
        const clave = this.opciones.onConflict;
        if (clave && filas.some((f) => f[clave] === p[clave])) continue;
        const fila = { id: nuevoId(), creado_en: new Date().toISOString(), ...p };
        filas.push(fila);
        res.push(fila);
      }
    } else {
      res = filas.filter((f) => this.filtros.every((fn) => fn(f)));
    }
    if (this.modo === "single") return res[0] ?? null;
    if (this.modo === "maybe") return res[0] ?? null;
    return res;
  }
  then<A, B>(ok?: ((v: { data: unknown; error: null }) => A | PromiseLike<A>) | null, ko?: ((e: unknown) => B | PromiseLike<B>) | null) {
    try {
      return Promise.resolve({ data: this.ejecutar(), error: null }).then(ok, ko);
    } catch (e) {
      return Promise.reject(e).then(ok, ko);
    }
  }
}
