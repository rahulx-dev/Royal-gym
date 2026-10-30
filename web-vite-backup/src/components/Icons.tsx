import React from 'react';
import {
  LayoutDashboard,
  Users,
  CreditCard,
  Settings,
  Phone,
  MessageSquare,
  Pencil,
  Plus,
  Search,
  ChevronLeft,
  ChevronRight,
  Check,
  Calendar,
  Clock,
  Smartphone,
  Banknote,
  Tag,
  Moon,
  Bell,
  Cloud,
  FileSpreadsheet,
  RotateCcw,
  Trash2,
  Undo2,
  AlertCircle,
  X,
  Share2,
  Shield,
  Lock,
  LogOut,
} from 'lucide-react';

export {
  LayoutDashboard as HomeIcon,
  Users as MembersIcon,
  CreditCard as PaymentsIcon,
  Settings as SettingsIcon,
  Phone as PhoneIcon,
  MessageSquare as MessageIcon,
  Pencil as EditIcon,
  Plus as PlusIcon,
  Search as SearchIcon,
  ChevronLeft as ChevronLeftIcon,
  ChevronRight as ChevronRightIcon,
  Check as CheckIcon,
  Calendar as CalendarIcon,
  Clock as ClockIcon,
  Smartphone as UpiIcon,
  Banknote as CashIcon,
  Tag as PlanIcon,
  Moon as AbsentIcon,
  Bell as BellIcon,
  Cloud as CloudIcon,
  FileSpreadsheet as LedgerIcon,
  RotateCcw as ResetIcon,
  Trash2 as TrashIcon,
  Undo2 as UndoIcon,
  AlertCircle as AlertIcon,
  X as CloseIcon,
  Share2 as ShareIcon,
  Shield as ShieldIcon,
  Lock as LockIcon,
  LogOut as LogOutIcon,
};

/**
 * Official Google 'G' Multi-Color Icon
 */
export const GoogleIcon: React.FC<{ size?: number; className?: string }> = ({
  size = 20,
  className = '',
}) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    className={className}
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
      fill="#4285F4"
    />
    <path
      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.1-6.72-4.93H1.25v3.15C3.26 21.36 7.33 24 12 24z"
      fill="#34A853"
    />
    <path
      d="M5.28 14.27c-.25-.72-.38-1.49-.38-2.27s.13-1.55.38-2.27V6.58H1.25C.45 8.18 0 9.99 0 12s.45 3.82 1.25 5.42l4.03-3.15z"
      fill="#FBBC05"
    />
    <path
      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.33 0 3.26 2.64 1.25 6.58l4.03 3.15c.95-2.83 3.6-4.98 6.72-4.98z"
      fill="#EA4335"
    />
  </svg>
);

/**
 * Proper WhatsApp Brand Glyph (no emoji)
 */
export const WhatsAppIcon: React.FC<{
  className?: string;
  size?: number;
  color?: string;
}> = ({ className = 'w-5 h-5', size = 20, color = '#25D366' }) => (
  <svg
    className={className}
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    xmlns="http://www.w3.org/2000/svg"
  >
    <path
      d="M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.414-.074-.124-.272-.198-.57-.347z"
      fill={color}
    />
    <path
      fillRule="evenodd"
      clipRule="evenodd"
      d="M12 2C6.477 2 2 6.477 2 12c0 1.89.524 3.66 1.433 5.176L2.05 21.95l4.908-1.353A9.954 9.954 0 0012 22c5.523 0 10-4.477 10-10S17.523 2 12 2zm0 18.25a8.21 8.21 0 01-4.28-1.196l-.307-.184-2.91.802.802-2.836-.201-.322A8.208 8.208 0 013.75 12c0-4.556 3.694-8.25 8.25-8.25s8.25 3.694 8.25 8.25-3.694 8.25-8.25 8.25z"
      fill={color}
    />
  </svg>
);
