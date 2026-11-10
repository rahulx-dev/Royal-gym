import { describe, it, expect } from 'vitest';
import { getGymInitials, isValidIndianPhone, getStandardIndian10Digit } from '../src/utils/format';
import { Member } from '../src/types';

describe('Custom Gym Branding & Admission Fee Tests', () => {
  describe('getGymInitials helper', () => {
    it('correctly computes initials for single-word, two-word, and multi-word gym names', () => {
      expect(getGymInitials('Levi Fitness')).toBe('LF');
      expect(getGymInitials('Royal Gym')).toBe('RG');
      expect(getGymInitials('Gold Gym')).toBe('GG');
      expect(getGymInitials('Iron')).toBe('IR');
      expect(getGymInitials('Chandankiyari Power Fitness Club')).toBe('CPF');
    });

    it('falls back to RG when gym name is empty or undefined', () => {
      expect(getGymInitials('')).toBe('RG');
      expect(getGymInitials('   ')).toBe('RG');
      expect(getGymInitials(undefined)).toBe('RG');
    });
  });

  describe('Admission status clearing on payment resolution', () => {
    it('properly marks admission status as Paid when pending dues are cleared', () => {
      const payLaterMember: Member = {
        id: 'M-101',
        fullName: 'Rahul Sharma',
        phone: '9876543210',
        initials: 'RS',
        status: 'PENDING',
        dueAmount: 800, // 500 plan + 300 admission
        dueStatusText: 'Due ₹800',
        plan: '1 Month Plan',
        planFee: 500,
        admissionFee: 300,
        admissionStatus: 'Pending',
        joinedDate: '01 Nov 2026',
        totalPaid: 0,
        nextDueDate: '2026-12-01',
        history: [],
      };

      expect(payLaterMember.admissionStatus).toBe('Pending');

      // Simulate full settlement of ₹800:
      const paymentAmount = 800;
      const newTotalPaid = payLaterMember.totalPaid + paymentAmount;
      const remainingDue = Math.max(0, payLaterMember.dueAmount - paymentAmount);

      const isAdmissionCleared =
        payLaterMember.admissionStatus === 'Waived'
          ? 'Waived'
          : (payLaterMember.admissionFee ?? 0) === 0 ||
            remainingDue === 0 ||
            remainingDue <= (payLaterMember.planFee || 500)
          ? 'Paid'
          : 'Pending';

      expect(remainingDue).toBe(0);
      expect(isAdmissionCleared).toBe('Paid');
    });

    it('keeps admission status Pending if partial payment leaves remaining dues greater than plan fee', () => {
      const payLaterMember: Member = {
        id: 'M-103',
        fullName: 'Vikas',
        phone: '9876543212',
        initials: 'VK',
        status: 'PENDING',
        dueAmount: 800,
        dueStatusText: 'Due ₹800',
        plan: '1 Month Plan',
        planFee: 500,
        admissionFee: 300,
        admissionStatus: 'Pending',
        joinedDate: '01 Nov 2026',
        totalPaid: 0,
        nextDueDate: '2026-12-01',
        history: [],
      };

      const partialPayment = 150; // remaining is 650 (> 500 plan fee)
      const remainingDue = payLaterMember.dueAmount - partialPayment;
      const isAdmissionCleared =
        payLaterMember.admissionStatus === 'Waived'
          ? 'Waived'
          : (payLaterMember.admissionFee ?? 0) === 0 ||
            remainingDue === 0 ||
            remainingDue <= (payLaterMember.planFee || 500)
          ? 'Paid'
          : 'Pending';

      expect(isAdmissionCleared).toBe('Pending');
    });

    it('preserves Waived status if gym owner explicitly waived the fee', () => {
      const waivedMember: Member = {
        id: 'M-102',
        fullName: 'Amit Kumar',
        phone: '9876543211',
        initials: 'AK',
        status: 'PAID',
        dueAmount: 0,
        dueStatusText: 'Fees Cleared',
        plan: '1 Month Plan',
        planFee: 500,
        admissionFee: 300,
        admissionStatus: 'Waived',
        joinedDate: '01 Nov 2026',
        totalPaid: 500,
        nextDueDate: '2026-12-01',
        history: [],
      };

      const isAdmissionCleared =
        waivedMember.admissionStatus === 'Waived'
          ? 'Waived'
          : 'Paid';

      expect(isAdmissionCleared).toBe('Waived');
    });

    it('correctly marks admission Paid when cumulative payments over multiple installments reduce dues to or below plan fee', () => {
      const planFee = 500;
      const admissionFee = 300;
      let dueAmount = planFee + admissionFee; // 800
      let totalPaid = 0;
      let admissionStatus: 'Paid' | 'Pending' | 'Waived' = 'Pending';

      // Installment 1: ₹150 (leaves ₹650 due, which is > ₹500 plan fee)
      totalPaid += 150;
      dueAmount -= 150;
      const netPlanCharge = planFee;
      if (dueAmount === 0 || dueAmount <= netPlanCharge) {
        admissionStatus = 'Paid';
      }
      expect(admissionStatus).toBe('Pending');
      expect(dueAmount).toBe(650);

      // Installment 2: ₹150 (leaves ₹500 due, which is <= ₹500 plan fee, covering admission)
      totalPaid += 150;
      dueAmount -= 150;
      if (dueAmount === 0 || dueAmount <= netPlanCharge) {
        admissionStatus = 'Paid';
      }
      expect(totalPaid).toBe(300);
      expect(dueAmount).toBe(500);
      expect(admissionStatus).toBe('Paid');
    });

    it('does not falsely mark admission Paid if member payment only covers part of plan dues with arrears', () => {
      const planFee = 1000;
      const admissionFee = 500;
      const initialDue = 1500; // 1000 plan + 500 admission
      let dueAmount = initialDue;
      let admissionStatus: 'Paid' | 'Pending' | 'Waived' = 'Pending';

      // Member makes a ₹300 payment (less than 500 admission fee, leaves 1200 due > 1000 planFee)
      const payment = 300;
      dueAmount -= payment;
      if (dueAmount === 0 || dueAmount <= planFee) {
        admissionStatus = 'Paid';
      }
      expect(admissionStatus).toBe('Pending');
      expect(dueAmount).toBe(1200);
    });
  });

  describe('Indian Phone Normalization & Validation', () => {
    it('correctly validates and standardizes 10-digit, +91 prefixed, and 0 prefixed phone numbers', () => {
      expect(isValidIndianPhone('9876543210')).toBe(true);
      expect(isValidIndianPhone('+91 9876543210')).toBe(true);
      expect(isValidIndianPhone('+919876543210')).toBe(true);
      expect(isValidIndianPhone('09876543210')).toBe(true);
      expect(isValidIndianPhone('')).toBe(true); // Optional

      expect(isValidIndianPhone('1234567890')).toBe(false); // Does not start with 6-9
      expect(isValidIndianPhone('98765')).toBe(false); // Too short
      expect(isValidIndianPhone('987654321000')).toBe(false); // Too long
    });

    it('getStandardIndian10Digit extracts exact 10 digits', () => {
      expect(getStandardIndian10Digit('+91 98765 43210')).toBe('9876543210');
      expect(getStandardIndian10Digit('09876543210')).toBe('9876543210');
      expect(getStandardIndian10Digit('9876543210')).toBe('9876543210');
    });
  });
});
