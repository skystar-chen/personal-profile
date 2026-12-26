import { create } from 'zustand';

export type ToastKind = 'error' | 'info' | 'success';

export interface ToastItem {
  id: string;
  kind: ToastKind;
  message: string;
}

interface ToastState {
  toasts: ToastItem[];
  push: (kind: ToastKind, message: string) => void;
  dismiss: (id: string) => void;
}

/** 轻提示停留时长（毫秒） */
const TOAST_DURATION = 2800;
/** 同屏最多堆叠条数，超出时丢弃最早的一条 */
const MAX_TOASTS = 3;
/** 按文案记录定时器，重复触发相同提示时重置倒计时 */
const timers = new Map<string, number>();

let sequence = 0;

function createToastId(): string {
  sequence += 1;
  return `toast-${Date.now().toString(36)}-${sequence}`;
}

export const useToastStore = create<ToastState>((set) => ({
  toasts: [],
  push: (kind, message) => {
    const id = createToastId();
    set((state) => ({
      toasts: [
        ...state.toasts.filter((item) => item.message !== message),
        { id, kind, message },
      ].slice(-MAX_TOASTS),
    }));
    const previousTimer = timers.get(message);
    if (previousTimer !== undefined) {
      window.clearTimeout(previousTimer);
    }
    const timer = window.setTimeout(() => {
      timers.delete(message);
      set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
    }, TOAST_DURATION);
    timers.set(message, timer);
  },
  dismiss: (id) => {
    set((state) => ({ toasts: state.toasts.filter((item) => item.id !== id) }));
  },
}));

/** 全局轻提示调用入口：toast.error('...') / toast.info('...') / toast.success('...') */
export const toast = {
  error: (message: string): void => useToastStore.getState().push('error', message),
  info: (message: string): void => useToastStore.getState().push('info', message),
  success: (message: string): void => useToastStore.getState().push('success', message),
};
