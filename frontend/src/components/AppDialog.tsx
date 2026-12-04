/**
 * Diálogos propios de la app (avisos y confirmaciones), en lugar de los del sistema.
 *
 * Antes notify/confirmAction usaban window.alert/confirm en web (cuadro negro del
 * navegador, con "OK" y el título repetido como pregunta) y Alert.alert en el teléfono.
 * Ahora todos pasan por esta cola y se dibujan con los colores de EcoRuta, igual en
 * iOS, Android y web. <DialogHost /> se monta una vez en App.
 */
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { THEME } from '../constants/theme';

export type DialogTone = 'default' | 'danger' | 'success';

export interface DialogRequest {
  title: string;
  message?: string;
  /** Botón principal. Sin cancelLabel es un aviso de un solo botón. */
  confirmLabel: string;
  cancelLabel?: string;
  tone?: DialogTone;
  onConfirm?: () => void;
  onCancel?: () => void;
}

type Listener = (queue: DialogRequest[]) => void;
let queue: DialogRequest[] = [];
const listeners = new Set<Listener>();
const emit = () => listeners.forEach((l) => l(queue));

/** ¿Hay un <DialogHost /> montado? Si no, notify.ts usa el diálogo del sistema. */
export const hasDialogHost = () => listeners.size > 0;

export function showDialog(req: DialogRequest) {
  queue = [...queue, req];
  emit();
}

function closeCurrent() {
  queue = queue.slice(1);
  emit();
}

const ICON: Record<DialogTone, keyof typeof MaterialCommunityIcons.glyphMap> = {
  default: 'information-outline',
  danger: 'alert-circle-outline',
  success: 'check-circle-outline',
};
const ICON_COLOR: Record<DialogTone, string> = {
  default: THEME.colors.primary,
  danger: THEME.colors.error,
  success: THEME.colors.success,
};
const ICON_BG: Record<DialogTone, string> = {
  default: THEME.colors.primarySoft,
  danger: THEME.colors.errorBg,
  success: THEME.colors.successBg,
};

export const DialogHost: React.FC = () => {
  const [items, setItems] = useState<DialogRequest[]>(queue);
  useEffect(() => {
    listeners.add(setItems);
    return () => {
      listeners.delete(setItems);
    };
  }, []);

  const current = items[0];
  if (!current) return null;
  const tone = current.tone ?? 'default';
  const twoButtons = Boolean(current.cancelLabel);

  const cancel = () => {
    closeCurrent();
    current.onCancel?.();
  };
  const confirm = () => {
    closeCurrent();
    current.onConfirm?.();
  };

  return (
    <Modal transparent visible animationType="fade" onRequestClose={twoButtons ? cancel : confirm} statusBarTranslucent>
      <Pressable style={styles.backdrop} onPress={twoButtons ? cancel : undefined} accessibilityLabel="Cerrar">
        <Pressable style={styles.card} onPress={() => {}} accessibilityViewIsModal accessibilityRole="alert">
          <View style={[styles.iconCircle, { backgroundColor: ICON_BG[tone] }]}>
            <MaterialCommunityIcons name={ICON[tone]} size={26} color={ICON_COLOR[tone]} />
          </View>
          <Text style={styles.title}>{current.title}</Text>
          {current.message ? <Text style={styles.message}>{current.message}</Text> : null}
          <View style={[styles.actions, !twoButtons && styles.actionsSingle]}>
            {twoButtons ? (
              <TouchableOpacity style={[styles.btn, styles.btnSecondary]} onPress={cancel} accessibilityRole="button">
                <Text style={styles.btnSecondaryText}>{current.cancelLabel}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity
              style={[styles.btn, tone === 'danger' ? styles.btnDanger : styles.btnPrimary]}
              onPress={confirm}
              accessibilityRole="button"
            >
              <Text style={styles.btnPrimaryText}>{current.confirmLabel}</Text>
            </TouchableOpacity>
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: THEME.colors.surface,
    borderRadius: THEME.borderRadius.xl,
    paddingHorizontal: 22,
    paddingTop: 24,
    paddingBottom: 18,
    alignItems: 'center',
  },
  iconCircle: { width: 52, height: 52, borderRadius: 26, alignItems: 'center', justifyContent: 'center', marginBottom: 12 },
  title: { fontSize: 18, fontWeight: '700', color: THEME.colors.textPrimary, textAlign: 'center' },
  message: { fontSize: 15, color: THEME.colors.textSecondary, textAlign: 'center', lineHeight: 21, marginTop: 8 },
  actions: { flexDirection: 'row', gap: 10, marginTop: 20, alignSelf: 'stretch' },
  actionsSingle: { justifyContent: 'center' },
  btn: { flex: 1, minHeight: 48, borderRadius: THEME.borderRadius.md, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 12 },
  btnPrimary: { backgroundColor: THEME.colors.primary },
  btnDanger: { backgroundColor: THEME.colors.error },
  btnSecondary: { borderWidth: 1, borderColor: THEME.colors.border, backgroundColor: THEME.colors.surface },
  btnPrimaryText: { fontSize: 15, fontWeight: '700', color: THEME.colors.textInverse, textAlign: 'center' },
  btnSecondaryText: { fontSize: 15, fontWeight: '600', color: THEME.colors.textPrimary, textAlign: 'center' },
});
