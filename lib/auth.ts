import { createClient } from "@/lib/supabase/server";

/** Corta la acción si quien la ejecuta no es editor (las acciones que llaman a Meta usan la service role). */
export async function requireEditor(): Promise<{ userId: string; rol: "editor" | "admin" }> {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error("Tenés que iniciar sesión.");
  const { data: editor } = await supabase.from("editors").select("rol").eq("id", auth.user.id).maybeSingle();
  if (!editor) throw new Error("Tu usuario no está habilitado como editor.");
  return { userId: auth.user.id, rol: editor.rol };
}
