/**
 * Seeds a small directory of synthetic, consented, currently available blood
 * donors so donor search has realistic sample cards to return. All userIds are
 * deterministic and never linked to real MediFlow accounts. Running the script
 * again updates the same records instead of creating duplicates.
 *
 * Run with:
 *   node --env-file=.env scripts/seed-dummy-blood-donors.mjs
 */
import mongoose from "mongoose";

const DUMMY_DONORS = [
  { id: "d0d0d0d0d0d0d0d0d0d00001", bloodGroup: "A+", district: "Dhaka", cityArea: "Dhanmondi", contactNumber: "01700000001" },
  { id: "d0d0d0d0d0d0d0d0d0d00002", bloodGroup: "A-", district: "Dhaka", cityArea: "Mirpur", contactNumber: "01700000002" },
  { id: "d0d0d0d0d0d0d0d0d0d00003", bloodGroup: "B+", district: "Dhaka", cityArea: "Uttara", contactNumber: "01700000003" },
  { id: "d0d0d0d0d0d0d0d0d0d00004", bloodGroup: "B-", district: "Dhaka", cityArea: "Mohammadpur", contactNumber: "01700000004" },
  { id: "d0d0d0d0d0d0d0d0d0d00005", bloodGroup: "AB+", district: "Dhaka", cityArea: "Gulshan", contactNumber: "01700000005" },
  { id: "d0d0d0d0d0d0d0d0d0d00006", bloodGroup: "AB-", district: "Dhaka", cityArea: "Banani", contactNumber: "01700000006" },
  { id: "d0d0d0d0d0d0d0d0d0d00007", bloodGroup: "O+", district: "Dhaka", cityArea: "Badda", contactNumber: "01700000007" },
  { id: "d0d0d0d0d0d0d0d0d0d00008", bloodGroup: "O-", district: "Dhaka", cityArea: "Motijheel", contactNumber: "01700000008" },
  { id: "d0d0d0d0d0d0d0d0d0d00009", bloodGroup: "A+", district: "Chattogram", cityArea: "Agrabad", contactNumber: "01700000009" },
  { id: "d0d0d0d0d0d0d0d0d0d00010", bloodGroup: "B+", district: "Chattogram", cityArea: "Khulshi", contactNumber: "01700000010" },
  { id: "d0d0d0d0d0d0d0d0d0d00011", bloodGroup: "O+", district: "Chattogram", cityArea: "Halishahar", contactNumber: "01700000011" },
  { id: "d0d0d0d0d0d0d0d0d0d00012", bloodGroup: "AB+", district: "Sylhet", cityArea: "Zindabazar", contactNumber: "01700000012" },
  { id: "d0d0d0d0d0d0d0d0d0d00013", bloodGroup: "B-", district: "Sylhet", cityArea: "Uposhohor", contactNumber: "01700000013" },
  { id: "d0d0d0d0d0d0d0d0d0d00014", bloodGroup: "O-", district: "Sylhet", cityArea: "Amberkhana", contactNumber: "01700000014" },
  { id: "d0d0d0d0d0d0d0d0d0d00015", bloodGroup: "A+", district: "Rajshahi", cityArea: "Shaheb Bazar", contactNumber: "01700000015" },
  { id: "d0d0d0d0d0d0d0d0d0d00016", bloodGroup: "O+", district: "Rajshahi", cityArea: "Kazihata", contactNumber: "01700000016" },
  { id: "d0d0d0d0d0d0d0d0d0d00017", bloodGroup: "B+", district: "Khulna", cityArea: "Sonadanga", contactNumber: "01700000017" },
  { id: "d0d0d0d0d0d0d0d0d0d00018", bloodGroup: "A-", district: "Khulna", cityArea: "Khalishpur", contactNumber: "01700000018" },
  { id: "d0d0d0d0d0d0d0d0d0d00019", bloodGroup: "O-", district: "Rangpur", cityArea: "Jahaj Company", contactNumber: "01700000019" },
  { id: "d0d0d0d0d0d0d0d0d0d00020", bloodGroup: "AB-", district: "Rangpur", cityArea: "Modern More", contactNumber: "01700000020" },
  { id: "d0d0d0d0d0d0d0d0d0d00021", bloodGroup: "B+", district: "Narayanganj", cityArea: "Chashara", contactNumber: "01700000021" },
  { id: "d0d0d0d0d0d0d0d0d0d00022", bloodGroup: "O+", district: "Gazipur", cityArea: "Tongi", contactNumber: "01700000022" },
  { id: "d0d0d0d0d0d0d0d0d0d00023", bloodGroup: "AB-", district: "Cumilla", cityArea: "Kandirpar", contactNumber: "01700000023" },
  { id: "d0d0d0d0d0d0d0d0d0d00024", bloodGroup: "A-", district: "Bogura", cityArea: "Satmatha", contactNumber: "01700000024" },
];

async function main() {
  const databaseUrl = process.env.DATABASE_URL ?? process.env.MONGODB_URI;
  if (!databaseUrl) {
    throw new Error("DATABASE_URL (or MONGODB_URI) is not configured");
  }

  await mongoose.connect(databaseUrl, { dbName: "MediFlow" });
  const donors = mongoose.connection.db.collection("blooddonors");
  const now = new Date();
  const consentAcceptedAt = new Date("2026-01-15T09:00:00.000Z");

  let created = 0;
  let updated = 0;

  for (const donor of DUMMY_DONORS) {
    const userId = new mongoose.Types.ObjectId(donor.id);
    const result = await donors.updateOne(
      { userId },
      {
        $set: {
          bloodGroup: donor.bloodGroup,
          district: donor.district,
          cityArea: donor.cityArea,
          contactNumber: donor.contactNumber,
          availabilityStatus: "Available",
          isActive: true,
          consentGiven: true,
          consentAcceptedAt,
          optedOutAt: null,
          updatedAt: now,
        },
        $setOnInsert: {
          userId,
          createdAt: now,
        },
      },
      { upsert: true },
    );

    if (result.upsertedCount > 0) {
      created += 1;
    } else {
      updated += 1;
    }
  }

  const available = await donors.countDocuments({
    isActive: true,
    consentGiven: true,
    availabilityStatus: "Available",
    userId: {
      $in: DUMMY_DONORS.map((donor) => new mongoose.Types.ObjectId(donor.id)),
    },
  });

  console.log(
    JSON.stringify(
      {
        created,
        updated,
        availableDummyDonors: available,
        totalAvailableDonors: await donors.countDocuments({
          isActive: true,
          consentGiven: true,
          availabilityStatus: "Available",
        }),
      },
      null,
      2,
    ),
  );

  await mongoose.disconnect();
}

main().catch(async (error) => {
  console.error("Dummy blood donor seed failed:", error);
  await mongoose.disconnect().catch(() => undefined);
  process.exit(1);
});
