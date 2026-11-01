import React, { createContext, useContext, useState, useCallback } from 'react';
import {
  RoyalActionSheet,
  RoyalAlertDialog,
  RoyalActionSheetOption,
} from '../components/RoyalActionSheet';
import { AlertTriangle, Trash2, CheckCircle2, Info } from 'lucide-react-native';

export type AlertType = 'warning' | 'error' | 'success' | 'info';

export interface ShowAlertOptions {
  title: string;
  message: string;
  type?: AlertType;
  confirmText?: string;
  cancelText?: string;
  destructive?: boolean;
  onConfirm?: () => void;
  onCancel?: () => void;
}

export interface ShowActionSheetOptions {
  title: string;
  subtitle?: string;
  options: RoyalActionSheetOption[];
  cancelText?: string;
  onCancel?: () => void;
}

interface AlertContextValue {
  showAlert: (opts: ShowAlertOptions) => void;
  showActionSheet: (opts: ShowActionSheetOptions) => void;
}

const AlertContext = createContext<AlertContextValue | null>(null);

export const AlertProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [alertDialog, setAlertDialog] = useState<{
    visible: boolean;
    title: string;
    message: string;
    icon?: React.ReactNode;
    iconBgColor?: string;
    confirmText?: string;
    cancelText?: string;
    destructive?: boolean;
    onConfirm: () => void;
    onCancel?: () => void;
  }>({
    visible: false,
    title: '',
    message: '',
    onConfirm: () => {},
  });

  const [actionSheet, setActionSheet] = useState<{
    visible: boolean;
    title: string;
    subtitle?: string;
    options: RoyalActionSheetOption[];
    cancelText?: string;
    onCancel: () => void;
  }>({
    visible: false,
    title: '',
    options: [],
    onCancel: () => {},
  });

  const showAlert = useCallback((opts: ShowAlertOptions) => {
    let icon = <Info size={24} color="#FFFFFF" strokeWidth={2.2} />;
    let iconBgColor = '#007AFF';

    if (opts.type === 'warning') {
      icon = <AlertTriangle size={24} color="#FFFFFF" strokeWidth={2.2} />;
      iconBgColor = '#FF9500';
    } else if (opts.type === 'error' || opts.destructive) {
      icon = <Trash2 size={24} color="#FFFFFF" strokeWidth={2.2} />;
      iconBgColor = '#FF3B30';
    } else if (opts.type === 'success') {
      icon = <CheckCircle2 size={24} color="#FFFFFF" strokeWidth={2.2} />;
      iconBgColor = '#34C759';
    }

    setAlertDialog({
      visible: true,
      title: opts.title,
      message: opts.message,
      icon,
      iconBgColor,
      confirmText: opts.confirmText || 'OK',
      cancelText: opts.cancelText,
      destructive: Boolean(opts.destructive),
      onConfirm: () => {
        setAlertDialog((prev) => ({ ...prev, visible: false }));
        if (opts.onConfirm) opts.onConfirm();
      },
      onCancel: opts.onCancel
        ? () => {
            setAlertDialog((prev) => ({ ...prev, visible: false }));
            opts.onCancel?.();
          }
        : undefined,
    });
  }, []);

  const showActionSheet = useCallback((opts: ShowActionSheetOptions) => {
    setActionSheet({
      visible: true,
      title: opts.title,
      subtitle: opts.subtitle,
      options: opts.options.map((opt) => ({
        ...opt,
        onPress: () => {
          setActionSheet((prev) => ({ ...prev, visible: false }));
          opt.onPress();
        },
      })),
      cancelText: opts.cancelText || 'Cancel',
      onCancel: () => {
        setActionSheet((prev) => ({ ...prev, visible: false }));
        opts.onCancel?.();
      },
    });
  }, []);

  return (
    <AlertContext.Provider value={{ showAlert, showActionSheet }}>
      {children}

      {/* Global Alert Dialog */}
      <RoyalAlertDialog
        visible={alertDialog.visible}
        title={alertDialog.title}
        message={alertDialog.message}
        icon={alertDialog.icon}
        iconBgColor={alertDialog.iconBgColor}
        confirmText={alertDialog.confirmText}
        cancelText={alertDialog.cancelText}
        destructive={alertDialog.destructive}
        onConfirm={alertDialog.onConfirm}
        onCancel={alertDialog.onCancel}
      />

      {/* Global Action Sheet */}
      <RoyalActionSheet
        visible={actionSheet.visible}
        title={actionSheet.title}
        subtitle={actionSheet.subtitle}
        options={actionSheet.options}
        cancelText={actionSheet.cancelText}
        onCancel={actionSheet.onCancel}
      />
    </AlertContext.Provider>
  );
};

const FALLBACK_ALERT_CONTEXT: AlertContextValue = {
  showAlert: () => {},
  showActionSheet: () => {},
};

export const useRoyalAlert = (): AlertContextValue => {
  const context = useContext(AlertContext);
  if (!context) {
    return FALLBACK_ALERT_CONTEXT;
  }
  return context;
};
