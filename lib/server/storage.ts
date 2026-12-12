import { supabaseAdmin } from "./supabase";

const BUCKET = "sd-stored-files";

// Arquivos privados (fotos, comprovantes e backups) no Supabase Storage.
// O navegador só recebe URLs assinadas temporárias geradas no servidor.
export const blobs = {
  async put(key: string, value: Uint8Array | string, options?: { contentType?: string }) {
    const body = typeof value === "string" ? new Blob([value], { type: options?.contentType }) : value;
    const { error } = await supabaseAdmin().storage.from(BUCKET).upload(key, body, {
      contentType: options?.contentType,
      upsert: true,
    });
    if (error) throw new Error(`Não foi possível salvar o arquivo: ${error.message}`);
  },
  async delete(key: string) {
    const { error } = await supabaseAdmin().storage.from(BUCKET).remove([key]);
    if (error) throw new Error(error.message);
  },
  async getUrl(key: string): Promise<string> {
    const { data, error } = await supabaseAdmin().storage.from(BUCKET).createSignedUrl(key, 60 * 60);
    if (error || !data?.signedUrl) throw new Error(error?.message || "Arquivo não encontrado.");
    return data.signedUrl;
  },
};
