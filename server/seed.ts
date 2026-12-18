// npm run seed: create or refresh the shared demo business (slug juniper-demo) in MONGODB_URI.
// Safe to run repeatedly: it upserts the business and regenerates only its seeded bookings.
import { SHARED_DEMO_SLUG } from '../shared/constants.js';
import { connectDb, disconnectDb } from './db.js';
import { requireMongoUri } from './lib/config.js';
import { Booking, Business, Service, Staff } from './models/index.js';
import { ensureSharedDemo } from './services/demo.js';

async function main() {
  await connectDb(requireMongoUri());
  await ensureSharedDemo({ force: true });
  const business = await Business.findOne({ slug: SHARED_DEMO_SLUG });
  if (!business) throw new Error('Seeding failed: the demo business was not created.');
  const [services, staff, bookings] = await Promise.all([
    Service.countDocuments({ businessId: business._id, archived: false }),
    Staff.countDocuments({ businessId: business._id, archived: false }),
    Booking.countDocuments({ businessId: business._id }),
  ]);
  console.log(`[seed] ${business.name} (/b/${business.slug}): ${services} services, ${staff} staff, ${bookings} bookings.`);
  await disconnectDb();
}

main().catch(async (err: unknown) => {
  console.error('[seed] failed:', err instanceof Error ? err.message : err);
  await disconnectDb().catch(() => undefined);
  process.exit(1);
});
