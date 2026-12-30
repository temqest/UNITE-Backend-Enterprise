"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.PROCESSING_FEE_PER_UNIT_PHP = exports.PAYMENT_STATUSES = exports.PAYMENT_METHODS = exports.REQUISITION_SOURCES = exports.REQUESTER_CATEGORIES = exports.BLOOD_COMPONENTS = exports.REQUISITION_URGENCIES = exports.REQUISITION_STATUSES = void 0;
exports.REQUISITION_STATUSES = [
    'pending_review',
    'approved_reserved',
    'ready_for_release',
    'dispatched_fulfilled',
    'declined',
];
exports.REQUISITION_URGENCIES = ['stat', 'urgent', 'routine'];
exports.BLOOD_COMPONENTS = ['Whole Blood', 'PRBC', 'Platelets', 'FFP'];
exports.REQUESTER_CATEGORIES = ['hospital', 'public'];
exports.REQUISITION_SOURCES = ['public_portal', 'staff_internal'];
exports.PAYMENT_METHODS = ['gcash', 'maya', 'qrph', 'onsite'];
exports.PAYMENT_STATUSES = ['paid_online', 'pay_onsite'];
exports.PROCESSING_FEE_PER_UNIT_PHP = {
    'Whole Blood': 1800,
    PRBC: 1800,
    Platelets: 1000,
    FFP: 1000,
};
