# Astittva Team Management System

Fresh React + Express + MongoDB Atlas starter.

- Database: `astittva_team_management`
- Initial administrator: `admin@astittva.com`
- Initial branch: Kolkata (`KOL`)
- Each branch has an independent reporting hierarchy; Admin can oversee all branches.
- Employee IDs and Position IDs are globally unique.

## Setup
1. Install Node.js 20+.
2. In `backend`, copy `.env.example` to `.env`; set the real Atlas password, a JWT secret of at least 32 characters, and a new private admin password of at least 12 characters.
3. Run `npm install`, `npm run seed`, then `npm run dev`.
4. In `frontend`, copy `.env.example` to `.env`, run `npm install`, then `npm run dev`.

MongoDB URI format:
`mongodb+srv://astittvamarketing_db_user:<URL_ENCODED_DB_PASSWORD>@cluster0.ose5cy0.mongodb.net/astittva_team_management?retryWrites=true&w=majority`

Never commit `.env`. Configure Atlas Database Access with least-privilege read/write access and allow the backend host in Network Access. Live Atlas connectivity cannot be verified until the real password and network access are configured.

Backend tests: `cd backend && npm test`.
