/**
 * Abre un archivo protegido pidiendo PRIMERO un enlace nuevo a la API.
 *
 * Los documentos se sirven con URLs firmadas que vencen a los 10 minutos. Antes
 * la app guardaba la URL al cargar la lista y, si la pantalla seguía abierta,
 * "Ver documento" abría una URL ya vencida. Ahora el enlace se pide en el
 * momento de abrir, así que el archivo se puede consultar siempre.
 *
 * En la web, el navegador bloquea ventanas que no se abren en el mismo toque del
 * usuario: por eso se abre la pestaña en blanco primero y se le pone la URL al
 * llegar el enlace.
 */
import { Linking, Platform } from 'react-native';

export interface FileLink {
  url: string;
  downloadUrl: string;
  expiresAt: string;
}

export async function openFreshLink(getLink: () => Promise<FileLink>, { download = false } = {}): Promise<void> {
  let pestaña: Window | null = null;
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    pestaña = window.open('', '_blank');
  }
  try {
    const link = await getLink();
    const destino = download ? link.downloadUrl : link.url;
    if (pestaña) {
      pestaña.location.href = destino;
    } else {
      await Linking.openURL(destino);
    }
  } catch (err) {
    pestaña?.close();
    throw err;
  }
}
