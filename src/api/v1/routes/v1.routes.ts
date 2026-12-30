import { Router } from 'express';
import { authRouter } from './auth';
import { eventsRouter } from './events';
import { notificationsRouter } from './notifications';
import { settingsRouter } from './settings';
import { usersRouter } from './users';
import { organizationsRouter } from './organizations';
import { geographicRouter } from './geographic';
import { inventoryRouter } from './inventory';
import { donorRouter } from './donor';
import { plottingCalendarsRouter } from './plotting-calendars';
import { coverageAreasRouter } from './coverage-areas';
import { analyticsRoutes } from './analytics/analytics.routes';
import { activityLogsRouter } from './activity-logs';
import { systemRouter } from './system/system.routes';
import { waitlistRouter } from './waitlist';
import { facilitiesRouter } from './facilities';

const v1Router = Router();

v1Router.use('/auth', authRouter);
v1Router.use('/users', usersRouter);
v1Router.use('/events', eventsRouter);
v1Router.use('/plotting-calendars', plottingCalendarsRouter);
v1Router.use('/notifications', notificationsRouter);
v1Router.use('/settings', settingsRouter);
v1Router.use('/organizations', organizationsRouter);
v1Router.use('/geographic', geographicRouter);
v1Router.use('/inventory', inventoryRouter);
v1Router.use('/donor', donorRouter);
v1Router.use('/coverage-areas', coverageAreasRouter);
v1Router.use('/analytics', analyticsRoutes);
v1Router.use('/activity-logs', activityLogsRouter);
v1Router.use('/system', systemRouter);
v1Router.use('/waitlist', waitlistRouter);
v1Router.use('/facilities', facilitiesRouter);

export { v1Router };
export default v1Router;
