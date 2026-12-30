"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.joinWaitlistController = joinWaitlistController;
const factory_1 = require("../../../../repositories/factory");
const waitlist_service_1 = require("../../../../services/waitlist/waitlist.service");
let waitlistServiceInstance = null;
function getWaitlistService() {
    if (!waitlistServiceInstance) {
        waitlistServiceInstance = new waitlist_service_1.WaitlistService((0, factory_1.createWaitlistRepository)());
    }
    return waitlistServiceInstance;
}
async function joinWaitlistController(req, res) {
    try {
        const body = (req.body ?? {});
        const email = typeof body.email === 'string' ? body.email : '';
        const source = typeof body.source === 'string' ? body.source : undefined;
        const result = await getWaitlistService().addToWaitlist({ email, source });
        if (result.error || !result.data) {
            res.status(500).json({
                success: false,
                error: {
                    code: result.error?.code ?? 'INTERNAL_ERROR',
                    message: result.error?.message ?? 'An unexpected error occurred.',
                },
            });
            return;
        }
        const statusCode = result.data.alreadyRegistered ? 200 : 201;
        res.status(statusCode).json({
            success: true,
            data: {
                status: result.data.status,
            },
            message: "You're on the list! We'll be in touch soon.",
        });
    }
    catch (error) {
        console.error('[waitlist] Controller error:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'INTERNAL_ERROR',
                message: 'An unexpected error occurred.',
            },
        });
    }
}
