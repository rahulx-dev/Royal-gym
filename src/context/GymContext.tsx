import React, { createContext, useContext, useState, useEffect, useMemo, useRef } from 'react';
import { Alert } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Member,
  MemberHistoryItem,
  PaymentTransaction,
  GymSettings,
  GymPlanConfig,
  FinancialStats,
  PaymentReceipt,
  PaymentMode,
  GymBackupData,
  DatabaseEnvelope,
  PaymentStatus,
} from '../types';
import {
  formatDate,
  formatTime,
  generateReceiptNumber,
  toLocalISODate,
  generateUniqueId,
} from '../utils/format';
import { migrateToV3, calculateNextDueDate } from '../utils/migrations';

const STORAGE_KEY_DATABASE_V3 = '@royal_gym_database_v3';
const STORAGE_KEY_MEMBERS = '@royal_gym_members_v2';
const STORAGE_KEY_PAYMENTS = '@royal_gym_payments_v2';
const STORAGE_KEY_SETTINGS = '@royal_gym_settings_v2';
const STORAGE_KEY_RECEIPT_SEQ = '@royal_gym_receipt_seq_v2';
const STORAGE_KEY_MEMBER_SEQ = '@royal_gym_member_seq_v2';

// 67 additional paid members to make exactly 82 total members (9 pending + 73 paid)
const ADDITIONAL_PAID_MEMBERS_DATA = [
  ['Kavita Sen', 'KS', '9812345678'],
  ['Aditya Rao', 'AR', '9823456789'],
  ['Suresh Raina', 'SR', '9834567890'],
  ['Priya Choudhary', 'PC', '9845678901'],
  ['Varun Dhawan', 'VD', '9856789012'],
  ['Neeraj Chopra', 'NC', '9867890123'],
  ['Sandeep Kumar', 'SK', '9878901234'],
  ['Sunita Devi', 'SD', '9889012345'],
  ['Pankaj Tripathi', 'PT', '9890123456'],
  ['Manoj Bajpayee', 'MB', '9801234567'],
  ['Alok Nath', 'AN', '9811122233'],
  ['Saurav Ganguly', 'SG', '9822233344'],
  ['Sachin Tendulkar', 'ST', '9833344455'],
  ['MS Dhoni', 'MD', '9844455566'],
  ['Virat Kohli', 'VK', '9855566677'],
  ['Jasprit Bumrah', 'JB', '9866677788'],
  ['Ravindra Jadeja', 'RJ', '9877788899'],
  ['Hardik Pandya', 'HP', '9888899900'],
  ['KL Rahul', 'KR', '9899900011'],
  ['Shreyas Iyer', 'SI', '9810011122'],
  ['Shubman Gill', 'SG', '9821122233'],
  ['Rishabh Pant', 'RP', '9832233344'],
  ['Mohammed Shami', 'MS', '9843344455'],
  ['Kuldeep Yadav', 'KY', '9854455566'],
  ['Axar Patel', 'AP', '9865566677'],
  ['Yuzvendra Chahal', 'YC', '9876677788'],
  ['Ishan Kishan', 'IK', '9887788899'],
  ['Sanju Samson', 'SS', '9898899900'],
  ['Suryakumar Yadav', 'SY', '9819900011'],
  ['Tilak Varma', 'TV', '9820011122'],
  ['Rinku Singh', 'RS', '9831122233'],
  ['Yashasvi Jaiswal', 'YJ', '9842233344'],
  ['Arshdeep Singh', 'AS', '9853344455'],
  ['Mukesh Kumar', 'MK', '9864455566'],
  ['Washington Sundar', 'WS', '9875566677'],
  ['Shivam Dube', 'SD', '9886677788'],
  ['Ravi Bishnoi', 'RB', '9897788899'],
  ['Avesh Khan', 'AK', '9818899900'],
  ['Deepak Chahar', 'DC', '9829900011'],
  ['Shardul Thakur', 'ST', '9830011122'],
  ['Umesh Yadav', 'UY', '9841122233'],
  ['Bhuvneshwar Kumar', 'BK', '9852233344'],
  ['Shikhar Dhawan', 'SD', '9863344455'],
  ['Cheteshwar Pujara', 'CP', '9874455566'],
  ['Ajinkya Rahane', 'AR', '9885566677'],
  ['Mayank Agarwal', 'MA', '9896677788'],
  ['Prithvi Shaw', 'PS', '9817788899'],
  ['Devdutt Padikkal', 'DP', '9828899900'],
  ['Ruturaj Gaikwad', 'RG', '9839900011'],
  ['Sai Sudharsan', 'SS', '9840011122'],
  ['Dhruv Jurel', 'DJ', '9851122233'],
  ['Sarfaraz Khan', 'SK', '9862233344'],
  ['Rajat Patidar', 'RP', '9873344455'],
  ['Abhimanyu Easwaran', 'AE', '9884455566'],
  ['KS Bharat', 'KB', '9895566677'],
  ['Jaydev Unadkat', 'JU', '9816677788'],
  ['Navdeep Saini', 'NS', '9827788899'],
  ['Prasidh Krishna', 'PK', '9838899900'],
  ['Mohammed Siraj', 'MS', '9849900011'],
  ['Umran Malik', 'UM', '9850011122'],
  ['T Natarajan', 'TN', '9861122233'],
  ['Rahul Chahar', 'RC', '9872233344'],
  ['Varun Chakravarthy', 'VC', '9883344455'],
  ['Shahbaz Ahmed', 'SA', '9894455566'],
  ['Venkatesh Iyer', 'VI', '9815566677'],
  ['Nitish Rana', 'NR', '9826677788'],
  ['Rahul Tewatia', 'RT', '9837788899'],
];

const INITIAL_MEMBERS: Member[] = [
  // 11 Top Members directly from User's Screenshot:
  {
    id: 'M-101',
    fullName: 'Rajesh Sharma',
    initials: 'RS',
    phone: '9826012345',
    status: 'PENDING',
    dueAmount: 500,
    dueStatusText: 'Due today',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 500,
    joinedDate: '15 Aug 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-101',
        monthYear: 'August 2024',
        date: 'Today',
        status: 'Cleared',
        details: 'Today • UPI (GPay)',
        amount: 500,
        receiptNumber: 'RG-2024-1049',
      },
    ],
  },
  {
    id: 'M-102',
    fullName: 'Vikram Verma',
    initials: 'VV',
    phone: '9425067119',
    status: 'PENDING',
    dueAmount: 200,
    dueStatusText: '₹200 remaining',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 300,
    joinedDate: '12 Jan 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-102',
        monthYear: 'August 2024',
        date: 'Today',
        status: 'Partial',
        details: 'Today • Cash Desk • Due ₹200',
        amount: 300,
        receiptNumber: 'RG-2024-1048',
      },
    ],
  },
  {
    id: 'M-103',
    fullName: 'Rahul Deshmukh',
    initials: 'RD',
    phone: '9811234567',
    status: 'PAID',
    dueAmount: 0,
    dueStatusText: 'Fees Cleared',
    plan: 'Annual Plan',
    planFee: 5000,
    totalPaid: 5000,
    joinedDate: '01 May 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-103',
        monthYear: 'August 2024',
        date: '01 Aug',
        status: 'Cleared',
        details: '01 Aug • UPI',
        amount: 5000,
        receiptNumber: 'RG-2024-1030',
      },
    ],
  },
  {
    id: 'M-104',
    fullName: 'Amit Patel',
    initials: 'AP',
    phone: '9876543210',
    status: 'PENDING',
    dueAmount: 500,
    dueStatusText: 'Due today',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 500,
    joinedDate: '01 Jun 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-104',
        monthYear: 'August 2024',
        date: 'Yesterday',
        status: 'Cleared',
        details: 'Yesterday • UPI (PPay (GPay))',
        amount: 500,
        receiptNumber: 'RG-2024-1047',
      },
    ],
  },
  {
    id: 'M-105',
    fullName: 'Sneha Kulkarni',
    initials: 'SK',
    phone: '9822334455',
    status: 'PAID',
    dueAmount: 0,
    dueStatusText: 'Fees Cleared',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 500,
    joinedDate: '10 Feb 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-105',
        monthYear: 'August 2024',
        date: 'Yesterday',
        status: 'Cleared',
        details: 'Yesterday • Cash',
        amount: 500,
        receiptNumber: 'RG-2024-1046',
      },
    ],
  },
  {
    id: 'M-106',
    fullName: 'Deepak Joshi',
    initials: 'DJ',
    phone: '9765432109',
    status: 'PENDING',
    dueAmount: 500,
    dueStatusText: 'Due today',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 1000,
    joinedDate: '05 Mar 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-106',
        monthYear: 'July 2024',
        date: '05 Jul',
        status: 'Cleared',
        details: '05 Jul • UPI',
        amount: 500,
        receiptNumber: 'RG-2024-1033',
      },
    ],
  },
  {
    id: 'M-107',
    fullName: 'Harpreet Singh',
    initials: 'HS',
    phone: '9833445566',
    status: 'PAID',
    dueAmount: 0,
    dueStatusText: 'Fees Cleared',
    plan: 'Quarterly Plan',
    planFee: 1500,
    totalPaid: 1500,
    joinedDate: '20 Jan 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-107',
        monthYear: 'August 2024',
        date: 'Yesterday',
        status: 'Cleared',
        details: 'Yesterday • UPI',
        amount: 1500,
        receiptNumber: 'RG-2024-1045',
      },
    ],
  },
  {
    id: 'M-108',
    fullName: 'Rohit Sharma',
    initials: 'RS',
    phone: '9899887766',
    status: 'PAID',
    dueAmount: 0,
    dueStatusText: 'Fees Cleared',
    plan: 'Quarterly Plan',
    planFee: 1500,
    totalPaid: 1500,
    joinedDate: '10 Apr 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-108',
        monthYear: 'August 2024',
        date: '10 Aug',
        status: 'Cleared',
        details: '10 Aug • UPI',
        amount: 1500,
        receiptNumber: 'RG-2024-1040',
      },
    ],
  },
  {
    id: 'M-109',
    fullName: 'Ananya Gupta',
    initials: 'AG',
    phone: '9844556677',
    status: 'PAID',
    dueAmount: 0,
    dueStatusText: 'Fees Cleared',
    plan: 'Quarterly Plan',
    planFee: 1500,
    totalPaid: 1500,
    joinedDate: '12 Feb 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-109',
        monthYear: 'August 2024',
        date: '08 Aug',
        status: 'Cleared',
        details: '08 Aug • UPI',
        amount: 1500,
        receiptNumber: 'RG-2024-1038',
      },
    ],
  },
  {
    id: 'M-110',
    fullName: 'Vikas Nair',
    initials: 'VN',
    phone: '9855667788',
    status: 'PENDING',
    dueAmount: 500,
    dueStatusText: 'Due today',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 1000,
    joinedDate: '15 Mar 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-110',
        monthYear: 'July 2024',
        date: '15 Jul',
        status: 'Cleared',
        details: '15 Jul • UPI',
        amount: 500,
        receiptNumber: 'RG-2024-1032',
      },
    ],
  },
  {
    id: 'M-111',
    fullName: 'Pooja Mehta',
    initials: 'PM',
    phone: '9866778899',
    status: 'PAID',
    dueAmount: 0,
    dueStatusText: 'Fees Cleared',
    plan: 'Annual Plan',
    planFee: 5000,
    totalPaid: 5000,
    joinedDate: '01 Jan 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [
      {
        id: 'H-111',
        monthYear: 'August 2024',
        date: '02 Aug',
        status: 'Cleared',
        details: '02 Aug • UPI',
        amount: 5000,
        receiptNumber: 'RG-2024-1035',
      },
    ],
  },

  // 4 Additional Pending Members (makes exactly 9 pending members total!):
  {
    id: 'M-112',
    fullName: 'Kunal Roy',
    initials: 'KR',
    phone: '9877889900',
    status: 'PENDING',
    dueAmount: 500,
    dueStatusText: 'Due today',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 500,
    joinedDate: '10 May 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [],
  },
  {
    id: 'M-113',
    fullName: 'Neha Kapoor',
    initials: 'NK',
    phone: '9888990011',
    status: 'PENDING',
    dueAmount: 500,
    dueStatusText: 'Due today',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 500,
    joinedDate: '15 May 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [],
  },
  {
    id: 'M-114',
    fullName: 'Arjun Reddy',
    initials: 'AR',
    phone: '9899001122',
    status: 'PENDING',
    dueAmount: 500,
    dueStatusText: 'Due today',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 500,
    joinedDate: '20 May 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [],
  },
  {
    id: 'M-115',
    fullName: 'Manish Sisodia',
    initials: 'MS',
    phone: '9810112233',
    status: 'PENDING',
    dueAmount: 500,
    dueStatusText: 'Due today',
    plan: 'Monthly Plan',
    planFee: 500,
    totalPaid: 500,
    joinedDate: '25 May 2024',
    admissionFee: 800,
    admissionStatus: 'Paid',
    history: [],
  },

  // 67 Additional Paid Members (brings total members to 82, with 73 paid and 9 pending!)
  ...ADDITIONAL_PAID_MEMBERS_DATA.map(([fullName, initials, phone], index) => {
    const id = `M-${116 + index}`;
    return {
      id,
      fullName,
      initials,
      phone,
      status: 'PAID' as const,
      dueAmount: 0,
      dueStatusText: 'Fees Cleared',
      plan: 'Monthly Plan',
      planFee: 500,
      totalPaid: 1500,
      joinedDate: '01 Jun 2024',
      admissionFee: 800,
      admissionStatus: 'Paid' as const,
      history: [
        {
          id: `H-${id}`,
          monthYear: 'August 2024',
          date: '01 Aug',
          status: 'Cleared' as const,
          details: '01 Aug • Regular Fee',
          amount: 500,
          receiptNumber: `RG-2024-${1000 + index}`,
        },
      ],
    };
  }),
];

// 14 Transactions matching the Payments screen exactly:
// Today: Rajesh Sharma (500 UPI) + Vikram Verma (300 CASH) = ₹800
// Yesterday: Amit Patel (500 UPI) + Sneha Kulkarni (500 CASH) + Harpreet Singh (1,500 UPI) = ₹2,500
// Earlier: Total UPI Digital = ₹26,200, Total Cash Desk = ₹12,200 -> Total Collected = ₹38,400!
const _now = new Date();
const _y = _now.getFullYear();
const _m = _now.getMonth();
const _todayIso = new Date(_y, _m, _now.getDate(), 14, 58).toISOString();
const _yesterdayIso = new Date(_y, _m, Math.max(1, _now.getDate() - 1), 14, 58).toISOString();
const _d10Iso = new Date(_y, _m, Math.max(1, _now.getDate() - 2), 11, 20).toISOString();
const _d08Iso = new Date(_y, _m, Math.max(1, _now.getDate() - 4), 12, 15).toISOString();
const _d02Iso = new Date(_y, _m, Math.max(1, _now.getDate() - 6), 9, 0).toISOString();
const _d01Iso = new Date(_y, _m, 1, 10, 30).toISOString();

const INITIAL_PAYMENTS: PaymentTransaction[] = [
  // Today (2 transactions = ₹800)
  {
    id: 'TXN-101',
    receiptNumber: 'RG-2024-1049',
    memberId: 'M-101',
    memberName: 'Rajesh Sharma',
    memberPhone: '9826012345',
    memberInitials: 'RS',
    amount: 500,
    mode: 'UPI',
    subMode: 'GPay',
    dateGroup: 'TODAY',
    dateStr: 'Today',
    time: '14:58 AM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _todayIso,
  },
  {
    id: 'TXN-102',
    receiptNumber: 'RG-2024-1048',
    memberId: 'M-102',
    memberName: 'Vikram Verma',
    memberPhone: '9425067119',
    memberInitials: 'VV',
    amount: 300,
    mode: 'CASH',
    subMode: 'DM 1 2 4of 2 • Desk 42 M',
    dateGroup: 'TODAY',
    dateStr: 'Today',
    time: '14:58 AM',
    status: 'Completed',
    remainingBalance: 200,
    createdAt: _todayIso,
  },

  // Yesterday (3 transactions = ₹2,500)
  {
    id: 'TXN-103',
    receiptNumber: 'RG-2024-1047',
    memberId: 'M-104',
    memberName: 'Amit Patel',
    memberPhone: '9876543210',
    memberInitials: 'AP',
    amount: 500,
    mode: 'UPI',
    subMode: 'PPay (GPay)',
    dateGroup: 'YESTERDAY',
    dateStr: 'Yesterday',
    time: '14:58 AM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _yesterdayIso,
  },
  {
    id: 'TXN-104',
    receiptNumber: 'RG-2024-1046',
    memberId: 'M-105',
    memberName: 'Sneha Kulkarni',
    memberPhone: '9822334455',
    memberInitials: 'SK',
    amount: 500,
    mode: 'CASH',
    subMode: '04:58 F58',
    dateGroup: 'YESTERDAY',
    dateStr: 'Yesterday',
    time: '04:58 PM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _yesterdayIso,
  },
  {
    id: 'TXN-105',
    receiptNumber: 'RG-2024-1045',
    memberId: 'M-107',
    memberName: 'Harpreet Singh',
    memberPhone: '9833445566',
    memberInitials: 'HS',
    amount: 1500,
    mode: 'UPI',
    subMode: 'UPI',
    dateGroup: 'YESTERDAY',
    dateStr: 'Yesterday',
    time: '14:58 AM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _yesterdayIso,
  },

  // Earlier transactions (August 2024)
  // UPI transactions bringing UPI Total to exactly ₹26,200
  {
    id: 'TXN-106',
    receiptNumber: 'RG-2024-1040',
    memberId: 'M-108',
    memberName: 'Rohit Sharma',
    memberPhone: '9899887766',
    memberInitials: 'RS',
    amount: 1500,
    mode: 'UPI',
    subMode: 'GPay',
    dateGroup: 'EARLIER',
    dateStr: '10 Aug',
    time: '11:20 AM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _d10Iso,
  },
  {
    id: 'TXN-107',
    receiptNumber: 'RG-2024-1038',
    memberId: 'M-109',
    memberName: 'Ananya Gupta',
    memberPhone: '9844556677',
    memberInitials: 'AG',
    amount: 1500,
    mode: 'UPI',
    subMode: 'PhonePe',
    dateGroup: 'EARLIER',
    dateStr: '08 Aug',
    time: '12:15 PM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _d08Iso,
  },
  {
    id: 'TXN-108',
    receiptNumber: 'RG-2024-1035',
    memberId: 'M-111',
    memberName: 'Pooja Mehta',
    memberPhone: '9866778899',
    memberInitials: 'PM',
    amount: 5000,
    mode: 'UPI',
    subMode: 'NetBanking',
    dateGroup: 'EARLIER',
    dateStr: '02 Aug',
    time: '09:00 AM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _d02Iso,
  },
  {
    id: 'TXN-109',
    receiptNumber: 'RG-2024-1030',
    memberId: 'M-103',
    memberName: 'Rahul Deshmukh',
    memberPhone: '9811234567',
    memberInitials: 'RD',
    amount: 5000,
    mode: 'UPI',
    subMode: 'GPay',
    dateGroup: 'EARLIER',
    dateStr: '01 Aug',
    time: '10:30 AM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _d01Iso,
  },
  {
    id: 'TXN-110',
    receiptNumber: 'RG-2024-1025',
    memberId: 'M-116',
    memberName: 'Kavita Sen',
    memberPhone: '9812345678',
    memberInitials: 'KS',
    amount: 5000,
    mode: 'UPI',
    subMode: 'Paytm',
    dateGroup: 'EARLIER',
    dateStr: '01 Aug',
    time: '02:45 PM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _d01Iso,
  },
  {
    id: 'TXN-111',
    receiptNumber: 'RG-2024-1020',
    memberId: 'M-117',
    memberName: 'Aditya Rao',
    memberPhone: '9823456789',
    memberInitials: 'AR',
    amount: 5700,
    mode: 'UPI',
    subMode: 'UPI',
    dateGroup: 'EARLIER',
    dateStr: '01 Aug',
    time: '04:10 PM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _d01Iso,
  },

  // Cash transactions bringing Cash Total to exactly ₹12,200
  {
    id: 'TXN-112',
    receiptNumber: 'RG-2024-1015',
    memberId: 'M-118',
    memberName: 'Suresh Raina',
    memberPhone: '9834567890',
    memberInitials: 'SR',
    amount: 3000,
    mode: 'CASH',
    subMode: 'Desk Cash',
    dateGroup: 'EARLIER',
    dateStr: '01 Aug',
    time: '05:00 PM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _d01Iso,
  },
  {
    id: 'TXN-113',
    receiptNumber: 'RG-2024-1010',
    memberId: 'M-119',
    memberName: 'Priya Choudhary',
    memberPhone: '9845678901',
    memberInitials: 'PC',
    amount: 4000,
    mode: 'CASH',
    subMode: 'Desk Cash',
    dateGroup: 'EARLIER',
    dateStr: '01 Aug',
    time: '05:30 PM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _d01Iso,
  },
  {
    id: 'TXN-114',
    receiptNumber: 'RG-2024-1005',
    memberId: 'M-120',
    memberName: 'Varun Dhawan',
    memberPhone: '9856789012',
    memberInitials: 'VD',
    amount: 4400,
    mode: 'CASH',
    subMode: 'Desk Cash',
    dateGroup: 'EARLIER',
    dateStr: '01 Aug',
    time: '06:00 PM',
    status: 'Completed',
    remainingBalance: 0,
    createdAt: _d01Iso,
  },
];

export const DEFAULT_PLANS: GymPlanConfig[] = [
  {
    id: 'plan_1',
    name: '1 Month Plan',
    durationMonths: 1,
    fee: 500,
    badge: 'Standard',
    subtitle: 'Billed every 1 month (30 days)',
  },
  {
    id: 'plan_2',
    name: '3 Months Plan',
    durationMonths: 3,
    fee: 1400,
    badge: 'Save ₹100',
    subtitle: 'Valid for 3 months',
  },
  {
    id: 'plan_3',
    name: '12 Months Plan',
    durationMonths: 12,
    fee: 5000,
    badge: 'Best Value',
    subtitle: '365 days access',
  },
];

const INITIAL_SETTINGS: GymSettings = {
  gymName: 'Royal Gym',
  location: 'Chandankiyari bokaro jharkhand',
  ownerName: 'Gym Admin',
  phone: '9826012345',
  monthlyFee: 500,
  quarterlyFee: 1400,
  admissionFee: 800,
  dueDatePolicy: '1st of every month',
  absentMonthPolicy: true,
  notificationReminders: true,
  dailySummaryTime: '08:00 AM',
  whatsAppTemplate:
    'Hello {name}, reminder from {gym} for your pending fee of {amount}. Please clear it at your earliest. Thank you!',
  isPasscodeEnabled: true,
  ownerPasscode: '1234',
  plans: DEFAULT_PLANS,
};

export const computeMemberDueStatus = (
  member: Member,
  settings: GymSettings
): {
  dueStatusText: string;
  status: 'PAID' | 'PENDING' | 'PARTIAL';
  dueAmount: number;
  isOverdue: boolean;
  daysRemainingOrOverdue: number;
} => {
  if (member.isArchived) {
    return {
      dueStatusText: 'Archived Member',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: 0,
    };
  }

  // Absent Month Policy: freeze dues when member is marked absent
  if (settings.absentMonthPolicy && member.isAbsent) {
    return {
      dueStatusText: 'Absent (Fee Paused by Policy)',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: 0,
    };
  }

  // Canonical calculation based on member.nextDueDate or settings.dueDatePolicy
  const now = new Date();
  const todayZero = new Date(now.getFullYear(), now.getMonth(), now.getDate());

  let targetDueDate: Date;
  if (member.nextDueDate) {
    targetDueDate = new Date(member.nextDueDate);
    if (isNaN(targetDueDate.getTime())) {
      targetDueDate = new Date(now.getFullYear(), now.getMonth(), 1);
    }
  } else {
    let dueDay = 1;
    const policyLower = (settings.dueDatePolicy || '').toLowerCase();
    if (policyLower.includes('joining')) {
      const parsedJoined = new Date(member.joinedDate);
      dueDay = !isNaN(parsedJoined.getDate()) ? parsedJoined.getDate() : 1;
    } else {
      const match = settings.dueDatePolicy.match(/\d+/);
      dueDay = match ? parseInt(match[0], 10) : 1;
    }
    const daysInThisMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();
    targetDueDate = new Date(now.getFullYear(), now.getMonth(), Math.min(dueDay, daysInThisMonth));
  }

  const targetZero = new Date(targetDueDate.getFullYear(), targetDueDate.getMonth(), targetDueDate.getDate());
  const diffTime = todayZero.getTime() - targetZero.getTime();
  const diffDays = Math.round(diffTime / (1000 * 60 * 60 * 24));

  // If member has explicit outstanding dueAmount > 0
  if (member.dueAmount > 0) {
    if (diffDays > 0) {
      return {
        dueStatusText: `Overdue by ${diffDays} day${diffDays > 1 ? 's' : ''}`,
        status: 'PENDING',
        dueAmount: member.dueAmount,
        isOverdue: true,
        daysRemainingOrOverdue: diffDays,
      };
    } else if (diffDays === 0) {
      return {
        dueStatusText: 'Due today',
        status: 'PENDING',
        dueAmount: member.dueAmount,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    } else {
      const daysLeft = Math.abs(diffDays);
      return {
        dueStatusText: `Due in ${daysLeft} day${daysLeft > 1 ? 's' : ''}`,
        status: 'PENDING',
        dueAmount: member.dueAmount,
        isOverdue: false,
        daysRemainingOrOverdue: daysLeft,
      };
    }
  }

  // Member dueAmount === 0 (previously cleared)
  // Check if recurring cycle has passed targetDueDate
  if (diffDays > 0) {
    const effectiveDue = Math.max(0, member.planFee - (member.advanceCredit || 0));
    if (effectiveDue > 0) {
      return {
        dueStatusText: `Overdue by ${diffDays} day${diffDays > 1 ? 's' : ''}`,
        status: 'PENDING',
        dueAmount: effectiveDue,
        isOverdue: true,
        daysRemainingOrOverdue: diffDays,
      };
    } else {
      return {
        dueStatusText: (member.advanceCredit || 0) > 0 ? 'Covered by Advance' : 'Fees Cleared',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    }
  } else if (diffDays === 0) {
    const effectiveDue = Math.max(0, member.planFee - (member.advanceCredit || 0));
    if (effectiveDue > 0) {
      return {
        dueStatusText: 'Due today',
        status: 'PENDING',
        dueAmount: effectiveDue,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    } else {
      return {
        dueStatusText: (member.advanceCredit || 0) > 0 ? 'Covered by Advance' : 'Fees Cleared',
        status: 'PAID',
        dueAmount: 0,
        isOverdue: false,
        daysRemainingOrOverdue: 0,
      };
    }
  } else {
    const daysLeft = Math.abs(diffDays);
    return {
      dueStatusText:
        (member.advanceCredit || 0) > 0 ? `Advance: ₹${member.advanceCredit}` : 'Fees Cleared',
      status: 'PAID',
      dueAmount: 0,
      isOverdue: false,
      daysRemainingOrOverdue: daysLeft,
    };
  }
};

export const parsePaymentDate = (
  p: PaymentTransaction
): { date: Date; confidence: 'exact' | 'legacy' | 'unknown' } => {
  if (p.createdAt) {
    const d = new Date(p.createdAt);
    if (!isNaN(d.getTime())) {
      return { date: d, confidence: 'exact' };
    }
  }

  if (p.dateStr === 'Today' || p.dateGroup === 'TODAY') {
    return { date: new Date(), confidence: 'legacy' };
  }
  if (p.dateStr === 'Yesterday' || p.dateGroup === 'YESTERDAY') {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return { date: d, confidence: 'legacy' };
  }

  if (p.dateStr) {
    const parsed = new Date(p.dateStr);
    if (!isNaN(parsed.getTime())) {
      return { date: parsed, confidence: 'legacy' };
    }

    const monthMap: Record<string, number> = {
      jan: 0,
      feb: 1,
      mar: 2,
      apr: 3,
      may: 4,
      jun: 5,
      jul: 6,
      aug: 7,
      sep: 8,
      oct: 9,
      nov: 10,
      dec: 11,
    };
    const lower = p.dateStr.toLowerCase();
    for (const [mName, mIdx] of Object.entries(monthMap)) {
      if (lower.includes(mName)) {
        const yMatch = lower.match(/\b(20\d\d)\b/);
        const y = yMatch ? parseInt(yMatch[1], 10) : 2024;
        const dMatch = lower.match(/\b(\d{1,2})\b/);
        const d = dMatch ? parseInt(dMatch[1], 10) : 1;
        return { date: new Date(y, mIdx, d), confidence: 'legacy' };
      }
    }
  }

  return { date: new Date(1970, 0, 1), confidence: 'unknown' };
};

export const getPaymentDateBucket = (p: PaymentTransaction): 'TODAY' | 'YESTERDAY' | 'EARLIER' => {
  const parsed = parsePaymentDate(p);
  if (parsed.confidence === 'unknown') {
    if (p.dateGroup === 'TODAY' || p.dateStr === 'Today') return 'TODAY';
    if (p.dateGroup === 'YESTERDAY' || p.dateStr === 'Yesterday') return 'YESTERDAY';
    return 'EARLIER';
  }
  const now = new Date();
  const txDate = parsed.date;

  const isToday =
    txDate.getDate() === now.getDate() &&
    txDate.getMonth() === now.getMonth() &&
    txDate.getFullYear() === now.getFullYear();
  if (isToday) return 'TODAY';

  const yesterday = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
  const isYesterday =
    txDate.getDate() === yesterday.getDate() &&
    txDate.getMonth() === yesterday.getMonth() &&
    txDate.getFullYear() === yesterday.getFullYear();
  if (isYesterday) return 'YESTERDAY';

  return 'EARLIER';
};

export interface BillingAccrualResult {
  updatedMembers: Member[];
  newTransactions: PaymentTransaction[];
}

export const processRecurringBilling = (
  currentMembers: Member[],
  currentSettings: GymSettings,
  reserveReceiptFn: () => string
): BillingAccrualResult => {
  const now = new Date();
  const todayStr = toLocalISODate(now);

  let hasChanges = false;
  const newTxns: PaymentTransaction[] = [];

  const updatedMembers = currentMembers.map((m) => {
    // 1. Skip archived members
    if (m.isArchived) return m;

    // 2. Skip absent members if absent month policy is active
    if (currentSettings.absentMonthPolicy && m.isAbsent) return m;

    // 3. Skip if nextDueDate is not set or in future
    if (!m.nextDueDate || m.nextDueDate > todayStr) return m;

    const planFee = typeof m.planFee === 'number' && m.planFee > 0 ? m.planFee : 500;
    const durationMonths = m.planDurationMonths || 1;
    let advance = typeof m.advanceCredit === 'number' && m.advanceCredit > 0 ? m.advanceCredit : 0;
    let accumulatedDue = m.dueAmount || 0;
    let totalPaid = m.totalPaid || 0;
    let updatedHistory = [...(m.history || [])];
    let lastBilledPeriod = m.lastBilledPeriod || '';

    let cursorDueDate = m.nextDueDate;
    let cycleCount = 0;
    const MAX_CYCLES = 60; // 5-year sanity bound

    while (cursorDueDate <= todayStr && cycleCount < MAX_CYCLES) {
      cycleCount++;
      const targetDate = new Date(cursorDueDate);
      const cyclePeriod = !isNaN(targetDate.getTime())
        ? targetDate.toLocaleString('en-US', { month: 'long', year: 'numeric' })
        : `Period ${cycleCount}`;

      const nextCycleDue = calculateNextDueDate(
        cursorDueDate,
        durationMonths,
        currentSettings.dueDatePolicy
      );

      // Check waiver under policy
      if (m.waivedPeriods && m.waivedPeriods.includes(cyclePeriod)) {
        cursorDueDate = nextCycleDue;
        continue;
      }

      // Check duplicate billing prevention
      if (lastBilledPeriod === cyclePeriod) {
        cursorDueDate = nextCycleDue;
        continue;
      }

      hasChanges = true;

      if (advance >= planFee) {
        // Advance credit covers this cycle
        advance -= planFee;
        totalPaid += planFee;
        const receiptNumber = reserveReceiptFn();

        const historyItem: MemberHistoryItem = {
          id: generateUniqueId('H-ADV'),
          monthYear: cyclePeriod,
          date: formatDate(now),
          status: 'Cleared',
          details: `${formatDate(now)} • Auto-Renewal via Advance Credit (₹${planFee})`,
          amount: planFee,
          receiptNumber,
        };

        const autoTxn: PaymentTransaction = {
          id: generateUniqueId('TXN-ADV'),
          receiptNumber,
          memberId: m.id,
          memberName: m.fullName,
          memberPhone: m.phone,
          memberInitials: m.initials,
          amount: planFee,
          mode: 'UPI',
          subMode: 'Advance Credit',
          dateGroup: 'TODAY',
          dateStr: 'Today',
          time: formatTime(now),
          status: 'Completed',
          remainingBalance: 0,
          createdAt: now.toISOString(),
          dateConfidence: 'exact',
        };
        newTxns.push(autoTxn);
        updatedHistory = [historyItem, ...updatedHistory];
        lastBilledPeriod = cyclePeriod;
      } else {
        // Advance does not cover: fee accrues
        const effectiveCharge = planFee - advance;
        accumulatedDue += effectiveCharge;

        const historyItem: MemberHistoryItem = {
          id: generateUniqueId('H-ACCRUE'),
          monthYear: cyclePeriod,
          date: formatDate(now),
          status: 'Pending',
          details: `${formatDate(now)} • Plan Fee Accrued for ${cyclePeriod} (₹${planFee}${
            advance > 0 ? ` - ₹${advance} Advance Applied` : ''
          })`,
          amount: planFee,
        };

        advance = 0;
        updatedHistory = [historyItem, ...updatedHistory];
        lastBilledPeriod = cyclePeriod;
      }

      cursorDueDate = nextCycleDue;
    }

    if (!hasChanges) return m;

    return {
      ...m,
      dueAmount: accumulatedDue,
      advanceCredit: advance > 0 ? advance : undefined,
      status: (accumulatedDue === 0 ? 'PAID' : 'PENDING') as PaymentStatus,
      dueStatusText:
        accumulatedDue === 0
          ? advance > 0
            ? `Advance: ₹${advance}`
            : 'Fees Cleared'
          : `Due ₹${accumulatedDue}`,
      totalPaid,
      lastBilledPeriod,
      nextDueDate: cursorDueDate,
      billingStartDate: todayStr,
      history: updatedHistory,
    };
  });

  return {
    updatedMembers: hasChanges ? updatedMembers : currentMembers,
    newTransactions: newTxns,
  };
};

interface GymContextType {
  members: Member[];
  payments: PaymentTransaction[];
  settings: GymSettings;
  stats: FinancialStats;
  isHydrated: boolean;
  markMemberPaid: (memberId: string, mode?: PaymentMode) => PaymentReceipt | null;
  recordCustomPayment: (
    memberId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ) => PaymentReceipt | null;
  addMember: (
    name: string,
    phone: string,
    plan: string,
    planFee: number,
    admissionFee: number,
    initialPaid: number,
    mode?: PaymentMode,
    joiningDate?: string,
    photoUri?: string,
    discount?: number
  ) => Member;
  deleteMember: (memberId: string, purgePayments?: boolean) => boolean;
  undoDeleteMember: () => boolean;
  hasDeletedMemberToUndo: boolean;
  waiveMemberFee: (memberId: string, reason?: string) => boolean;
  toggleMemberAbsent: (memberId: string) => boolean;
  exportBackup: () => Promise<GymBackupData>;
  restoreBackup: (backup: GymBackupData) => Promise<boolean>;
  updateSettings: (newSettings: Partial<GymSettings>) => void;
  resetToSampleData: () => void;
}

const GymContext = createContext<GymContextType | null>(null);

export const GymProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [members, setMembers] = useState<Member[]>(INITIAL_MEMBERS);
  const [payments, setPayments] = useState<PaymentTransaction[]>(INITIAL_PAYMENTS);
  const [settings, setSettings] = useState<GymSettings>(INITIAL_SETTINGS);
  const [deletedBackup, setDeletedBackup] = useState<{
    member: Member;
    index: number;
    purgedPayments: PaymentTransaction[];
  } | null>(null);
  const [receiptSeq, setReceiptSeq] = useState(1050);
  const [memberSeq, setMemberSeq] = useState(183);
  const [isHydrated, setIsHydrated] = useState(false);
  const [isStorageCorrupted, setIsStorageCorrupted] = useState(false);

  // Synchronous atomic refs for race-free monotonic reservation
  const receiptSeqRef = useRef(1050);
  const memberSeqRef = useRef(183);

  useEffect(() => {
    receiptSeqRef.current = receiptSeq;
  }, [receiptSeq]);

  useEffect(() => {
    memberSeqRef.current = memberSeq;
  }, [memberSeq]);

  const reserveReceiptNumber = (): string => {
    const current = receiptSeqRef.current;
    receiptSeqRef.current = current + 1;
    setReceiptSeq(current + 1);
    return generateReceiptNumber(current, 'RG');
  };

  const reserveMemberId = (): string => {
    const current = memberSeqRef.current;
    memberSeqRef.current = current + 1;
    setMemberSeq(current + 1);
    return `M-${current}`;
  };

  // Load from AsyncStorage on mount
  useEffect(() => {
    let isMounted = true;
    (async () => {
      try {
        const [
          storedEnvelope,
          storedMembers,
          storedPayments,
          storedSettings,
          storedReceiptSeq,
          storedMemberSeq,
        ] = await Promise.all([
          AsyncStorage.getItem(STORAGE_KEY_DATABASE_V3),
          AsyncStorage.getItem(STORAGE_KEY_MEMBERS),
          AsyncStorage.getItem(STORAGE_KEY_PAYMENTS),
          AsyncStorage.getItem(STORAGE_KEY_SETTINGS),
          AsyncStorage.getItem(STORAGE_KEY_RECEIPT_SEQ),
          AsyncStorage.getItem(STORAGE_KEY_MEMBER_SEQ),
        ]);

        let rawMembers = INITIAL_MEMBERS;
        let rawPayments = INITIAL_PAYMENTS;
        let rawSettings = INITIAL_SETTINGS;
        let rawReceiptSeq = 1050;
        let rawMemberSeq = 183;
        let parseFailed = false;

        if (storedEnvelope !== null) {
          try {
            const envelope: DatabaseEnvelope = JSON.parse(storedEnvelope);
            if (
              envelope &&
              envelope.version === 3 &&
              Array.isArray(envelope.members) &&
              Array.isArray(envelope.payments)
            ) {
              rawMembers = envelope.members;
              rawPayments = envelope.payments;
              if (envelope.settings && envelope.settings.gymName) {
                rawSettings = { ...INITIAL_SETTINGS, ...envelope.settings };
              }
              if (typeof envelope.receiptSeq === 'number' && envelope.receiptSeq > 0) {
                rawReceiptSeq = envelope.receiptSeq;
              }
              if (typeof envelope.memberSeq === 'number' && envelope.memberSeq > 0) {
                rawMemberSeq = envelope.memberSeq;
              }
            } else {
              parseFailed = true;
            }
          } catch (err) {
            parseFailed = true;
            console.error('Failed to parse database envelope JSON:', err);
          }
        }

        // If envelope parsing failed, attempt legacy fallback recovery
        if (parseFailed) {
          let legacyRecovered = false;
          if (storedMembers) {
            try {
              const parsed = JSON.parse(storedMembers);
              if (Array.isArray(parsed) && parsed.length > 0) {
                rawMembers = parsed;
                legacyRecovered = true;
              }
            } catch {}
          }
          if (storedPayments) {
            try {
              const parsedP = JSON.parse(storedPayments);
              if (Array.isArray(parsedP)) rawPayments = parsedP;
            } catch {}
          }
          if (storedSettings) {
            try {
              const parsedS = JSON.parse(storedSettings);
              if (parsedS && parsedS.gymName) rawSettings = { ...INITIAL_SETTINGS, ...parsedS };
            } catch {}
          }

          if (!legacyRecovered) {
            // Unrecoverable raw data: stash it so it is never lost, and prevent overwriting
            const corruptedBackupKey = `@royal_gym_corrupt_stash_${Date.now()}`;
            if (storedEnvelope) {
              await AsyncStorage.setItem(corruptedBackupKey, storedEnvelope).catch(() => {});
            }
            if (isMounted) setIsStorageCorrupted(true);
            Alert.alert(
              'Database Warning',
              'An issue occurred reading local database. A secure snapshot was preserved. Please restore from your latest backup in Settings.'
            );
          }
        } else if (storedEnvelope === null) {
          // Fresh install or migration from legacy keys
          if (storedMembers) {
            try {
              const parsed = JSON.parse(storedMembers);
              if (Array.isArray(parsed)) rawMembers = parsed;
            } catch {}
          }
          if (storedPayments) {
            try {
              const parsedP = JSON.parse(storedPayments);
              if (Array.isArray(parsedP)) rawPayments = parsedP;
            } catch {}
          }
          if (storedSettings) {
            try {
              const parsed = JSON.parse(storedSettings);
              rawSettings = {
                ...INITIAL_SETTINGS,
                ...parsed,
                plans:
                  parsed.plans && Array.isArray(parsed.plans) && parsed.plans.length > 0
                    ? parsed.plans
                    : DEFAULT_PLANS,
              };
            } catch {}
          }
          if (storedReceiptSeq) {
            const num = parseInt(storedReceiptSeq, 10);
            if (!isNaN(num) && num > 0) rawReceiptSeq = num;
          }
          if (storedMemberSeq) {
            const num = parseInt(storedMemberSeq, 10);
            if (!isNaN(num) && num > 0) rawMemberSeq = num;
          }
        }

        // Run safe versioned migration
        const migrated = migrateToV3({
          members: rawMembers,
          payments: rawPayments,
          settings: rawSettings,
        });

        // Strict Sequence Reconciliation: scan actual records to guarantee zero ID/receipt collision
        let maxExistingReceipt = 0;
        for (const p of migrated.payments) {
          const match = p.receiptNumber.match(/\d+$/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (!isNaN(num) && num > maxExistingReceipt) maxExistingReceipt = num;
          }
        }

        let maxExistingMember = 0;
        for (const m of migrated.members) {
          const match = m.id.match(/\d+$/);
          if (match) {
            const num = parseInt(match[0], 10);
            if (!isNaN(num) && num > maxExistingMember) maxExistingMember = num;
          }
        }

        const safeReceiptSeq = Math.max(rawReceiptSeq, maxExistingReceipt + 1, 1050);
        const safeMemberSeq = Math.max(rawMemberSeq, maxExistingMember + 1, 183);

        receiptSeqRef.current = safeReceiptSeq;
        setReceiptSeq(safeReceiptSeq);
        memberSeqRef.current = safeMemberSeq;
        setMemberSeq(safeMemberSeq);

        // Process automatic recurring billing cycles (advance credit coverage or fee accrual)
        const { updatedMembers, newTransactions } = processRecurringBilling(
          migrated.members,
          rawSettings,
          () => {
            const cur = receiptSeqRef.current;
            receiptSeqRef.current = cur + 1;
            setReceiptSeq(cur + 1);
            return generateReceiptNumber(cur, 'RG');
          }
        );

        const finalPayments = newTransactions.length > 0
          ? [...newTransactions, ...migrated.payments]
          : migrated.payments;

        setMembers(updatedMembers);
        setPayments(finalPayments);
        setSettings(rawSettings);

        // Commit single authoritative atomic envelope to persistent storage (only if not unrecoverably corrupt)
        if (!parseFailed) {
          const initialEnvelope: DatabaseEnvelope = {
            version: 3,
            timestamp: new Date().toISOString(),
            settings: rawSettings,
            members: updatedMembers,
            payments: finalPayments,
            receiptSeq: receiptSeqRef.current,
            memberSeq: safeMemberSeq,
          };
          await AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(initialEnvelope));
        }
      } catch (err) {
        console.warn('AsyncStorage load failed:', err);
      } finally {
        if (isMounted) {
          setIsHydrated(true);
        }
      }
    })();
    return () => {
      isMounted = false;
    };
  }, []);

  // Synchronize unified atomic envelope whenever state updates (guarded against corruption overwrite)
  useEffect(() => {
    if (!isHydrated || isStorageCorrupted) return;
    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings,
      members,
      payments,
      receiptSeq: receiptSeqRef.current,
      memberSeq: memberSeqRef.current,
    };
    AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(envelope)).catch((err) => {
      console.error('Failed to sync database envelope to storage:', err);
    });
  }, [members, payments, settings, isHydrated, isStorageCorrupted]);

  // Synchronized Members with Due Policy and Absent Month Status
  const computedMembers = useMemo(() => {
    return members.map((m) => {
      const computed = computeMemberDueStatus(m, settings);
      return {
        ...m,
        dueAmount: computed.dueAmount,
        dueStatusText: computed.dueStatusText,
        status: computed.status,
      };
    });
  }, [members, settings]);

  // Derived Dynamic Financial & Member Stats
  const stats: FinancialStats = useMemo(() => {
    const activeMembers = computedMembers.filter((m) => !m.isArchived);
    const totalCollected = payments.reduce((acc, curr) => acc + curr.amount, 0);
    const totalPending = activeMembers.reduce((acc, curr) => acc + curr.dueAmount, 0);
    const totalRevenueTarget = totalCollected + totalPending;
    const settlementRatio =
      totalRevenueTarget > 0 ? Math.round((totalCollected / totalRevenueTarget) * 100) : 100;

    const activeCount = activeMembers.length;
    const paidCount = activeMembers.filter((m) => m.dueAmount === 0).length;
    const pendingCount = activeMembers.filter((m) => m.dueAmount > 0).length;

    // Derived dynamic collection growth from real monthly totals
    const now = new Date();
    const thisMonth = now.getMonth();
    const thisYear = now.getFullYear();
    const prevMonth = thisMonth === 0 ? 11 : thisMonth - 1;
    const prevYear = thisMonth === 0 ? thisYear - 1 : thisYear;

    const thisMonthTotal = payments
      .filter((p) => {
        const parsed = parsePaymentDate(p);
        if (parsed.confidence === 'unknown') return false;
        return parsed.date.getMonth() === thisMonth && parsed.date.getFullYear() === thisYear;
      })
      .reduce((acc, c) => acc + c.amount, 0);

    const prevMonthTotal = payments
      .filter((p) => {
        const parsed = parsePaymentDate(p);
        if (parsed.confidence === 'unknown') return false;
        return parsed.date.getMonth() === prevMonth && parsed.date.getFullYear() === prevYear;
      })
      .reduce((acc, c) => acc + c.amount, 0);

    const collectionGrowthPct =
      prevMonthTotal > 0
        ? Math.round(((thisMonthTotal - prevMonthTotal) / prevMonthTotal) * 100)
        : 10;

    const outstandingRatePct =
      totalRevenueTarget > 0 ? Number(((totalPending / totalRevenueTarget) * 100).toFixed(1)) : 0;

    return {
      totalCollected,
      totalPending,
      settlementRatio,
      activeCount,
      paidCount,
      pendingCount,
      collectionGrowthPct,
      outstandingRatePct,
    };
  }, [computedMembers, payments]);

  // Quick Mark Member Paid
  const markMemberPaid = (memberId: string, mode: PaymentMode = 'UPI'): PaymentReceipt | null => {
    const member = members.find((m) => m.id === memberId);
    if (!member || member.dueAmount <= 0) return null;

    const amountPaid = member.dueAmount;
    const receiptNumber = reserveReceiptNumber();

    const now = new Date();
    const todayStr = toLocalISODate(now);
    const baseDateStr = member.nextDueDate || todayStr;
    let nextDueDate = calculateNextDueDate(
      baseDateStr,
      member.planDurationMonths || 1,
      settings.dueDatePolicy
    );
    if (new Date(nextDueDate).getTime() <= now.getTime()) {
      nextDueDate = calculateNextDueDate(
        todayStr,
        member.planDurationMonths || 1,
        settings.dueDatePolicy
      );
    }

    const historyItem = {
      id: generateUniqueId('H'),
      monthYear: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      date: formatDate(now),
      status: 'Cleared' as const,
      details: `${formatDate(now)} • Full Clearance • ${mode}`,
      amount: amountPaid,
      receiptNumber,
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          return {
            ...m,
            dueAmount: 0,
            status: 'PAID',
            dueStatusText: (m.advanceCredit || 0) > 0 ? `Advance: ₹${m.advanceCredit}` : 'Fees Cleared',
            totalPaid: m.totalPaid + amountPaid,
            nextDueDate,
            billingStartDate: todayStr,
            history: [historyItem, ...m.history],
          };
        }
        return m;
      })
    );

    const newTxn: PaymentTransaction = {
      id: generateUniqueId('TXN'),
      receiptNumber,
      memberId: member.id,
      memberName: member.fullName,
      memberPhone: member.phone,
      memberInitials: member.initials,
      amount: amountPaid,
      mode,
      dateGroup: 'TODAY',
      dateStr: 'Today',
      time: formatTime(now),
      status: 'Completed',
      remainingBalance: 0,
      createdAt: now.toISOString(),
      dateConfidence: 'exact',
    };

    setPayments((prev) => [newTxn, ...prev]);

    return {
      receiptNumber,
      date: formatDate(now),
      time: formatTime(now),
      memberName: member.fullName,
      phone: member.phone,
      memberId: member.id,
      amount: amountPaid,
      mode,
      plan: member.plan,
      gymName: settings.gymName,
      location: settings.location,
      remainingDue: 0,
    };
  };

  // Record Custom Partial or Full Payment with Advance Credit tracking
  const recordCustomPayment = (
    memberId: string,
    amount: number,
    mode: PaymentMode,
    note?: string
  ): PaymentReceipt | null => {
    const member = members.find((m) => m.id === memberId);
    if (!member || amount <= 0) return null;

    const receiptNumber = reserveReceiptNumber();

    const now = new Date();
    const todayStr = toLocalISODate(now);
    let remainingDue = 0;
    let newAdvance = member.advanceCredit || 0;

    if (amount > member.dueAmount) {
      const excess = amount - member.dueAmount;
      newAdvance += excess;
      remainingDue = 0;
    } else {
      remainingDue = member.dueAmount - amount;
    }

    const newStatus = remainingDue === 0 ? ('PAID' as const) : ('PARTIAL' as const);

    let nextDueDate = member.nextDueDate;
    if (remainingDue === 0) {
      const baseDateStr = member.nextDueDate || todayStr;
      nextDueDate = calculateNextDueDate(
        baseDateStr,
        member.planDurationMonths || 1,
        settings.dueDatePolicy
      );
      if (new Date(nextDueDate).getTime() <= now.getTime()) {
        nextDueDate = calculateNextDueDate(
          todayStr,
          member.planDurationMonths || 1,
          settings.dueDatePolicy
        );
      }
    }

    const historyItem = {
      id: generateUniqueId('H'),
      monthYear: now.toLocaleString('en-US', { month: 'long', year: 'numeric' }),
      date: formatDate(now),
      status: remainingDue === 0 ? ('Cleared' as const) : ('Partial' as const),
      details:
        note ||
        (amount > member.dueAmount
          ? `${formatDate(now)} • ${mode} • Cleared ₹${member.dueAmount} + ₹${amount - member.dueAmount} Advance`
          : `${formatDate(now)} • ${mode} payment`),
      amount,
      receiptNumber,
    };

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          return {
            ...m,
            dueAmount: remainingDue,
            advanceCredit: newAdvance > 0 ? newAdvance : undefined,
            status: newStatus,
            dueStatusText:
              remainingDue === 0
                ? newAdvance > 0
                  ? `Advance: ₹${newAdvance}`
                  : 'Fees Cleared'
                : `₹${remainingDue} remaining`,
            totalPaid: m.totalPaid + amount,
            nextDueDate: remainingDue === 0 ? nextDueDate : m.nextDueDate,
            billingStartDate: remainingDue === 0 ? todayStr : m.billingStartDate,
            history: [historyItem, ...m.history],
          };
        }
        return m;
      })
    );

    const newTxn: PaymentTransaction = {
      id: generateUniqueId('TXN'),
      receiptNumber,
      memberId: member.id,
      memberName: member.fullName,
      memberPhone: member.phone,
      memberInitials: member.initials,
      amount,
      mode,
      dateGroup: 'TODAY',
      dateStr: 'Today',
      time: formatTime(now),
      status: 'Completed',
      remainingBalance: remainingDue,
      createdAt: now.toISOString(),
      dateConfidence: 'exact',
    };

    setPayments((prev) => [newTxn, ...prev]);

    return {
      receiptNumber,
      date: formatDate(now),
      time: formatTime(now),
      memberName: member.fullName,
      phone: member.phone,
      memberId: member.id,
      amount,
      mode,
      plan: member.plan,
      gymName: settings.gymName,
      location: settings.location,
      remainingDue,
    };
  };

  // Add Member with Atomic Monotonic IDs
  const addMember = (
    name: string,
    phone: string,
    plan: string,
    planFee: number,
    admissionFee: number,
    initialPaid: number,
    mode: PaymentMode = 'UPI',
    joiningDate?: string,
    photoUri?: string,
    discount?: number
  ): Member => {
    const finalDiscount = Math.max(0, discount || 0);
    const totalRequired = Math.max(0, planFee + admissionFee - finalDiscount);
    let dueAmount = 0;
    let advanceCredit = 0;

    if (initialPaid > totalRequired) {
      advanceCredit = initialPaid - totalRequired;
      dueAmount = 0;
    } else {
      dueAmount = totalRequired - initialPaid;
    }

    const id = reserveMemberId();
    const initials =
      name
        .split(' ')
        .filter(Boolean)
        .map((w) => w[0])
        .join('')
        .slice(0, 2)
        .toUpperCase() || 'M';

    const finalJoinDate = joiningDate || formatDate(new Date());

    let durationMonths = 1;
    const lowerPlan = plan.toLowerCase();
    if (lowerPlan.includes('annual') || lowerPlan.includes('12 month') || lowerPlan.includes('year')) {
      durationMonths = 12;
    } else if (lowerPlan.includes('quarter') || lowerPlan.includes('3 month')) {
      durationMonths = 3;
    }

    const nextDueDate = calculateNextDueDate(
      finalJoinDate,
      durationMonths,
      settings.dueDatePolicy
    );

    const newMember: Member = {
      id,
      fullName: name,
      phone,
      initials,
      status: dueAmount === 0 ? 'PAID' : 'PENDING',
      dueAmount,
      dueStatusText:
        dueAmount === 0
          ? advanceCredit > 0
            ? `Advance: ₹${advanceCredit}`
            : 'Fees Cleared'
          : `Due ₹${dueAmount}`,
      plan,
      planFee,
      totalPaid: initialPaid,
      joinedDate: finalJoinDate,
      billingStartDate: finalJoinDate,
      nextDueDate,
      planDurationMonths: durationMonths,
      isAbsent: false,
      waivedPeriods: [],
      admissionFee,
      admissionStatus: initialPaid >= admissionFee ? 'Paid' : 'Pending',
      photoUri,
      discount: finalDiscount > 0 ? finalDiscount : undefined,
      advanceCredit: advanceCredit > 0 ? advanceCredit : undefined,
      history:
        initialPaid > 0
          ? [
              {
                id: generateUniqueId('H'),
                monthYear: 'Initial Admission',
                date: finalJoinDate,
                status: dueAmount === 0 ? 'Cleared' : 'Partial',
                details: `Admission Payment: ₹${initialPaid} • ${mode}${finalDiscount > 0 ? ` (Discount: ₹${finalDiscount})` : ''}`,
                amount: initialPaid,
              },
            ]
          : [],
    };

    setMembers((prev) => [newMember, ...prev]);

    if (initialPaid > 0) {
      const receiptNumber = reserveReceiptNumber();
      const now = new Date();
      const newTxn: PaymentTransaction = {
        id: generateUniqueId('TXN'),
        receiptNumber,
        memberId: id,
        memberName: name,
        memberPhone: phone,
        memberInitials: initials,
        amount: initialPaid,
        mode,
        subMode: mode === 'UPI' ? 'UPI / Online' : 'Cash Desk',
        dateGroup: 'TODAY',
        dateStr: 'Today',
        time: formatTime(now),
        status: 'Completed',
        remainingBalance: dueAmount,
        createdAt: now.toISOString(),
      };
      setPayments((prev) => [newTxn, ...prev]);
    }

    return newMember;
  };

  // Delete Member with Archival or Purge option
  const deleteMember = (memberId: string, purgePayments = false): boolean => {
    const idx = members.findIndex((m) => m.id === memberId);
    if (idx === -1) return false;
    const target = members[idx];

    const backupPayments = purgePayments
      ? payments.filter((p) => p.memberId === memberId)
      : [];
    setDeletedBackup({ member: target, index: idx, purgedPayments: backupPayments });

    if (purgePayments) {
      setMembers((prev) => prev.filter((m) => m.id !== memberId));
      setPayments((prev) => prev.filter((p) => p.memberId !== memberId));
    } else {
      // Soft-delete / Archive so payment ledger and receipts stay 100% historically valid
      setMembers((prev) =>
        prev.map((m) =>
          m.id === memberId
            ? { ...m, isArchived: true, status: 'PAID', dueAmount: 0, dueStatusText: 'Archived Member' }
            : m
        )
      );
    }

    setTimeout(() => {
      setDeletedBackup((curr) => (curr?.member.id === memberId ? null : curr));
    }, 6000);

    return true;
  };

  const undoDeleteMember = (): boolean => {
    if (!deletedBackup) return false;
    setMembers((prev) => {
      const copy = [...prev];
      if (deletedBackup.purgedPayments.length > 0) {
        copy.splice(deletedBackup.index, 0, deletedBackup.member);
      } else {
        const idx = copy.findIndex((m) => m.id === deletedBackup.member.id);
        if (idx !== -1) {
          copy[idx] = { ...deletedBackup.member, isArchived: false };
        } else {
          copy.splice(deletedBackup.index, 0, { ...deletedBackup.member, isArchived: false });
        }
      }
      return copy;
    });

    if (deletedBackup.purgedPayments.length > 0) {
      setPayments((prev) => [...deletedBackup.purgedPayments, ...prev]);
    }

    setDeletedBackup(null);
    return true;
  };

  // Waive Member Fee under Absent Month Policy (Prevents duplicate waivers)
  const waiveMemberFee = (memberId: string, reason = 'Absent Month Policy Waiver'): boolean => {
    const member = members.find((m) => m.id === memberId);
    if (!member || member.dueAmount <= 0) return false;

    const now = new Date();
    const currentPeriod = now.toLocaleString('en-US', { month: 'long', year: 'numeric' });

    // Prevent double-waivers for the same period
    if (member.waivedPeriods && member.waivedPeriods.includes(currentPeriod)) {
      return false;
    }

    const waivedAmount = member.dueAmount;
    const historyItem: MemberHistoryItem = {
      id: generateUniqueId('H'),
      monthYear: currentPeriod,
      date: formatDate(now),
      status: 'Waived',
      details: `${formatDate(now)} • ${reason} • Waived ₹${waivedAmount} (${currentPeriod})`,
      amount: 0,
    };

    const todayStr = toLocalISODate(now);
    const nextDueDate = calculateNextDueDate(
      todayStr,
      member.planDurationMonths || 1,
      settings.dueDatePolicy
    );

    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          const updatedPeriods = [...(m.waivedPeriods || []), currentPeriod];
          return {
            ...m,
            dueAmount: 0,
            status: 'PAID',
            isAbsent: true,
            absentFrom: m.absentFrom || todayStr,
            waivedPeriods: updatedPeriods,
            nextDueDate,
            dueStatusText: 'Fees Cleared (Waived)',
            history: [historyItem, ...m.history],
          };
        }
        return m;
      })
    );
    return true;
  };

  // Toggle Member Absent Flag for Automatic Fee Pause & Resume
  const toggleMemberAbsent = (memberId: string): boolean => {
    const now = new Date();
    const todayStr = toLocalISODate(now);
    setMembers((prev) =>
      prev.map((m) => {
        if (m.id === memberId) {
          const nextAbsent = !m.isAbsent;
          if (nextAbsent) {
            // Pausing: stash dueAmount into pausedDueAmount
            return {
              ...m,
              isAbsent: true,
              pausedDueAmount: m.dueAmount,
              dueAmount: 0,
              absentFrom: todayStr,
              absentUntil: undefined,
              status: 'PAID',
              dueStatusText: 'Absent (Fees Paused)',
            };
          } else {
            // Resuming: restore paused dues, reset billing cycle from today
            const restoredDue = m.pausedDueAmount !== undefined ? m.pausedDueAmount : m.dueAmount;
            const newNextDueDate = calculateNextDueDate(
              todayStr,
              m.planDurationMonths || 1,
              settings.dueDatePolicy
            );
            return {
              ...m,
              isAbsent: false,
              pausedDueAmount: undefined,
              dueAmount: restoredDue,
              status: restoredDue === 0 ? 'PAID' : 'PENDING',
              absentUntil: todayStr,
              billingStartDate: todayStr,
              nextDueDate: newNextDueDate,
              dueStatusText: restoredDue === 0 ? 'Fees Cleared' : `Due ₹${restoredDue}`,
            };
          }
        }
        return m;
      })
    );
    return true;
  };

  // Real Database Backup & Restore with Strict Schema Validation
  const exportBackup = async (): Promise<GymBackupData> => {
    const now = new Date().toISOString();
    // Exclude ownerPasscode from exported backup for security
    const { ownerPasscode: _, ...safeSettings } = settings;
    const backup: GymBackupData = {
      app: 'RoyalGym',
      version: '3.0',
      exportedAt: now,
      settings: safeSettings as GymSettings,
      members,
      payments,
      receiptSeq: receiptSeqRef.current,
      memberSeq: memberSeqRef.current,
    };

    setSettings((s) => ({ ...s, lastSynced: now }));
    await AsyncStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify({ ...settings, lastSynced: now })).catch(() => {});
    return backup;
  };

  const restoreBackup = async (data: GymBackupData): Promise<boolean> => {
    if (!data || data.app !== 'RoyalGym' || !Array.isArray(data.members) || !Array.isArray(data.payments)) {
      throw new Error('Invalid Royal Gym backup file: root structure is missing or malformed.');
    }

    const memberIdSet = new Set<string>();
    const txnIdSet = new Set<string>();
    const receiptNumSet = new Set<string>();

    // 1. Transactional validation & normalization of members
    const normalizedMembers: Member[] = [];
    for (const m of data.members) {
      if (!m || typeof m !== 'object') {
        throw new Error('Backup contains an invalid member entry.');
      }
      if (typeof m.id !== 'string' || !m.id.trim()) {
        throw new Error('Member record missing valid ID.');
      }
      if (memberIdSet.has(m.id)) {
        throw new Error(`Duplicate member ID found in backup: ${m.id}`);
      }
      memberIdSet.add(m.id);

      if (typeof m.fullName !== 'string' || !m.fullName.trim()) {
        throw new Error(`Member ${m.id} has invalid full name.`);
      }
      if (typeof m.dueAmount !== 'number' || isNaN(m.dueAmount) || m.dueAmount < 0) {
        throw new Error(`Member ${m.fullName} has invalid due amount.`);
      }
      if (typeof m.totalPaid !== 'number' || isNaN(m.totalPaid) || m.totalPaid < 0) {
        throw new Error(`Member ${m.fullName} has invalid total paid amount.`);
      }
      if (
        m.advanceCredit !== undefined &&
        (typeof m.advanceCredit !== 'number' || isNaN(m.advanceCredit) || m.advanceCredit < 0)
      ) {
        throw new Error(`Member ${m.fullName} has invalid advance credit value.`);
      }
      if (typeof m.planFee !== 'number' || isNaN(m.planFee) || m.planFee < 0) {
        throw new Error(`Member ${m.fullName} has invalid plan fee.`);
      }
      if (typeof m.admissionFee !== 'number' || isNaN(m.admissionFee) || m.admissionFee < 0) {
        throw new Error(`Member ${m.fullName} has invalid admission fee.`);
      }
      if (!Array.isArray(m.history)) {
        throw new Error(`Member ${m.fullName} history must be an array.`);
      }
      for (const h of m.history) {
        if (
          !h ||
          typeof h !== 'object' ||
          typeof h.id !== 'string' ||
          typeof h.amount !== 'number' ||
          isNaN(h.amount) ||
          h.amount < 0
        ) {
          throw new Error(`Member ${m.fullName} contains an invalid history record.`);
        }
      }

      normalizedMembers.push({
        ...m,
        phone: typeof m.phone === 'string' ? m.phone.trim() : '',
        initials: m.initials || m.fullName.slice(0, 2).toUpperCase(),
        plan: m.plan || '1 Month Plan',
        planFee: m.planFee,
        admissionFee: m.admissionFee,
        admissionStatus: m.admissionStatus || 'Paid',
        status: m.dueAmount === 0 ? 'PAID' : 'PENDING',
        dueStatusText: m.dueStatusText || (m.dueAmount === 0 ? 'Fees Cleared' : `Due ₹${m.dueAmount}`),
        history: m.history,
        isArchived: Boolean(m.isArchived),
        isAbsent: Boolean(m.isAbsent),
        waivedPeriods: Array.isArray(m.waivedPeriods) ? m.waivedPeriods : [],
      });
    }

    // 2. Transactional validation & normalization of payments
    const normalizedPayments: PaymentTransaction[] = [];
    for (const p of data.payments) {
      if (!p || typeof p !== 'object') {
        throw new Error('Backup contains an invalid payment transaction.');
      }
      if (typeof p.id !== 'string' || !p.id.trim()) {
        throw new Error('Payment transaction missing valid ID.');
      }
      if (txnIdSet.has(p.id)) {
        throw new Error(`Duplicate transaction ID found in backup: ${p.id}`);
      }
      txnIdSet.add(p.id);

      if (typeof p.receiptNumber !== 'string' || !p.receiptNumber.trim()) {
        throw new Error(`Transaction ${p.id} missing valid receipt number.`);
      }
      if (receiptNumSet.has(p.receiptNumber)) {
        throw new Error(`Duplicate receipt number in backup: ${p.receiptNumber}`);
      }
      receiptNumSet.add(p.receiptNumber);

      if (typeof p.amount !== 'number' || isNaN(p.amount) || p.amount <= 0 || !isFinite(p.amount)) {
        throw new Error(`Transaction ${p.receiptNumber} has invalid payment amount.`);
      }
      if (p.mode !== 'UPI' && p.mode !== 'CASH') {
        throw new Error(`Transaction ${p.receiptNumber} has unsupported mode: ${p.mode}`);
      }

      // Referential integrity check: payment must belong to an existing member
      if (!memberIdSet.has(p.memberId)) {
        throw new Error(`Payment ${p.receiptNumber} references non-existent member ID: ${p.memberId}`);
      }

      normalizedPayments.push({
        ...p,
        memberName: p.memberName || 'Member',
        memberPhone: p.memberPhone || '',
        memberInitials: p.memberInitials || 'M',
        dateGroup: p.dateGroup || 'EARLIER',
        dateStr: p.dateStr || 'Recent',
        time: p.time || '12:00 PM',
        status: p.status || 'Completed',
        remainingBalance:
          typeof p.remainingBalance === 'number' && p.remainingBalance >= 0 ? p.remainingBalance : 0,
      });
    }

    // 3. Monotonic sequences: guarantee imported backup never rolls back counters
    let maxImportedReceipt = data.receiptSeq || 0;
    for (const p of normalizedPayments) {
      const match = p.receiptNumber.match(/\d+$/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (!isNaN(num) && num > maxImportedReceipt) maxImportedReceipt = num;
      }
    }
    const safeReceiptSeq = Math.max(receiptSeqRef.current, maxImportedReceipt + 1, 1050);

    let maxImportedMember = data.memberSeq || 0;
    for (const m of normalizedMembers) {
      const match = m.id.match(/\d+$/);
      if (match) {
        const num = parseInt(match[0], 10);
        if (!isNaN(num) && num > maxImportedMember) maxImportedMember = num;
      }
    }
    const safeMemberSeq = Math.max(memberSeqRef.current, maxImportedMember + 1, 183);

    // 4. Atomic Commit: Write to single persistent envelope storage FIRST
    let mergedSettings: GymSettings | undefined;
    if (data.settings && typeof data.settings === 'object' && data.settings.gymName) {
      const { ownerPasscode: _, ...safeSettings } = data.settings;
      mergedSettings = { ...settings, ...safeSettings };
    }

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings: mergedSettings || settings,
      members: normalizedMembers,
      payments: normalizedPayments,
      receiptSeq: safeReceiptSeq,
      memberSeq: safeMemberSeq,
    };

    // Strictly atomic single-key write: if it fails, nothing is committed
    await AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(envelope));

    // Parallel writes to legacy keys for backward-compatibility (non-blocking)
    AsyncStorage.setItem(STORAGE_KEY_MEMBERS, JSON.stringify(normalizedMembers)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_PAYMENTS, JSON.stringify(normalizedPayments)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_RECEIPT_SEQ, String(safeReceiptSeq)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_MEMBER_SEQ, String(safeMemberSeq)).catch(() => {});
    if (mergedSettings) {
      AsyncStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(mergedSettings)).catch(() => {});
    }

    // Commit to in-memory state ONLY after atomic disk write succeeds
    receiptSeqRef.current = safeReceiptSeq;
    setReceiptSeq(safeReceiptSeq);
    memberSeqRef.current = safeMemberSeq;
    setMemberSeq(safeMemberSeq);

    setMembers(normalizedMembers);
    setPayments(normalizedPayments);
    if (mergedSettings) {
      setSettings(mergedSettings);
    }

    return true;
  };

  const updateSettings = (newSettings: Partial<GymSettings>) => {
    setSettings((prev) => {
      const updated = { ...prev, ...newSettings };
      if (newSettings.plans && newSettings.plans.length > 0) {
        const p1 = newSettings.plans.find((p) => p.durationMonths === 1) || newSettings.plans[0];
        const p2 = newSettings.plans.find((p) => p.durationMonths === 3) || newSettings.plans[1];
        if (p1) updated.monthlyFee = p1.fee;
        if (p2) updated.quarterlyFee = p2.fee;
      }
      return updated;
    });
  };

  const resetToSampleData = () => {
    setMembers(INITIAL_MEMBERS);
    setPayments(INITIAL_PAYMENTS);
    setSettings(INITIAL_SETTINGS);
    const nextSafeReceiptSeq = Math.max(receiptSeqRef.current, 1050);
    const nextSafeMemberSeq = Math.max(memberSeqRef.current, 183);
    setReceiptSeq(nextSafeReceiptSeq);
    setMemberSeq(nextSafeMemberSeq);
    receiptSeqRef.current = nextSafeReceiptSeq;
    memberSeqRef.current = nextSafeMemberSeq;

    const envelope: DatabaseEnvelope = {
      version: 3,
      timestamp: new Date().toISOString(),
      settings: INITIAL_SETTINGS,
      members: INITIAL_MEMBERS,
      payments: INITIAL_PAYMENTS,
      receiptSeq: nextSafeReceiptSeq,
      memberSeq: nextSafeMemberSeq,
    };
    AsyncStorage.setItem(STORAGE_KEY_DATABASE_V3, JSON.stringify(envelope)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_MEMBERS, JSON.stringify(INITIAL_MEMBERS)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_PAYMENTS, JSON.stringify(INITIAL_PAYMENTS)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_SETTINGS, JSON.stringify(INITIAL_SETTINGS)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_RECEIPT_SEQ, String(nextSafeReceiptSeq)).catch(() => {});
    AsyncStorage.setItem(STORAGE_KEY_MEMBER_SEQ, String(nextSafeMemberSeq)).catch(() => {});
  };

  return (
    <GymContext.Provider
      value={{
        members: computedMembers,
        payments,
        settings,
        stats,
        isHydrated,
        markMemberPaid,
        recordCustomPayment,
        addMember,
        deleteMember,
        undoDeleteMember,
        hasDeletedMemberToUndo: Boolean(deletedBackup),
        waiveMemberFee,
        toggleMemberAbsent,
        exportBackup,
        restoreBackup,
        updateSettings,
        resetToSampleData,
      }}
    >
      {children}
    </GymContext.Provider>
  );
};

export const useGym = () => {
  const context = useContext(GymContext);
  if (!context) {
    throw new Error('useGym must be used within a GymProvider');
  }
  return context;
};
