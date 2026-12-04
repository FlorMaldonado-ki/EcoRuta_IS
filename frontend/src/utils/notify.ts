import { Alert, Platform } from 'react-native';
import { hasDialogHost, showDialog, type DialogTone } from '../components/AppDialog';

/**
 * Avisos y confirmaciones con el diálogo propio de la app (components/AppDialog).
 * Solo si todavía no hay un <DialogHost /> montado se usa el del sistema.
 */

/** Acciones que conviene pintar en rojo (llamar a emergencias, cancelar, suspender…). */
const PELIGRO = /911|cancelar|eliminar|suspender|rechazar|borrar/i;

function sistema(title: string, message: string, buttons?: Parameters<typeof Alert.alert>[2]) {
  if (Platform.OS === 'web') {
    if (buttons && buttons.length > 1) {
      if (window.confirm(`${title}\n\n${message}`)) buttons[1]?.onPress?.();
    } else {
      window.alert(`${title}\n\n${message}`);
      buttons?.[0]?.onPress?.();
    }
    return;
  }
  Alert.alert(title, message, buttons);
}

/** Aviso informativo con un botón "Entendido". */
export function notify(title: string, message: string, tone: DialogTone = 'default') {
  if (!hasDialogHost()) return sistema(title, message);
  showDialog({ title, message, confirmLabel: 'Entendido', tone });
}

/** Aviso con un único botón que ejecuta una acción al cerrarlo (p. ej. navegar). */
export function notifyThen(title: string, message: string, buttonLabel: string, onClose: () => void) {
  if (!hasDialogHost()) return sistema(title, message, [{ text: buttonLabel, onPress: onClose }]);
  showDialog({ title, message, confirmLabel: buttonLabel, onConfirm: onClose, tone: 'success' });
}

/** Pregunta con botón de acción y "Ahora no" (p. ej. "Reenviar enlace", "Llamar al 911"). */
export function confirmAction(
  title: string,
  message: string,
  actionLabel: string,
  onConfirm: () => void,
  opts?: { tone?: DialogTone; cancelLabel?: string },
) {
  if (!hasDialogHost()) {
    return sistema(title, message, [{ text: 'Cerrar', style: 'cancel' }, { text: actionLabel, onPress: onConfirm }]);
  }
  showDialog({
    title,
    message,
    confirmLabel: actionLabel,
    cancelLabel: opts?.cancelLabel ?? 'Ahora no',
    tone: opts?.tone ?? (PELIGRO.test(actionLabel) ? 'danger' : 'default'),
    onConfirm,
  });
}
