import { PrismaClient, StaffRole } from '@prisma/client';
import bcrypt from 'bcryptjs';
const prisma = new PrismaClient();
async function seed() {
    const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
    const password = process.env.ADMIN_PASSWORD;
    if (!email || !password || password.length < 12) {
        throw new Error('Set ADMIN_EMAIL and an ADMIN_PASSWORD of at least 12 characters in backend/.env before seeding.');
    }
    await prisma.user.upsert({
        where: { email },
        update: {},
        create: {
            email,
            fullName: 'Hotel Administrator',
            passwordHash: await bcrypt.hash(password, 12),
            role: StaffRole.ADMIN,
        },
    });
    const roomTypes = [
        { type: 'Standard', name: 'Standard Room', price: 25, capacity: 2, count: 15 },
        { type: 'Deluxe', name: 'Deluxe Room', price: 35, capacity: 2, count: 10 },
        { type: 'Family', name: 'Family Room', price: 45, capacity: 4, count: 5 },
    ];
    let roomNumber = 101;
    for (const roomType of roomTypes) {
        for (let index = 0; index < roomType.count; index += 1) {
            const number = String(roomNumber++);
            await prisma.room.upsert({
                where: { number },
                update: {},
                create: {
                    number,
                    name: roomType.name,
                    type: roomType.type,
                    pricePerNight: roomType.price,
                    capacity: roomType.capacity,
                    amenities: ['Wi-Fi', 'Air conditioning', 'Private bathroom'],
                    description: `Comfortable ${roomType.type.toLowerCase()} accommodation in Siem Reap.`,
                },
            });
        }
    }
}
seed()
    .then(() => console.log('Database seed completed.'))
    .catch((error) => {
    console.error('Database seed failed:', error);
    process.exitCode = 1;
})
    .finally(async () => prisma.$disconnect());
