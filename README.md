# TicketFlow – Customer Support Ticket Tracker

A full-stack customer support management application designed to help support agents manage customer complaints, assign tickets, track progress and maintain communication through a centralized dashboard.

Customers can securely log in and track the status of their support tickets.

🌐 **Live Demo:** [TicketFlow](https://ticketflowx.netlify.app/)

---

## 🚀 Features

### Agent Dashboard

- Secure login and authentication
- Create and manage support tickets
- Assign and reassign tickets to agents
- Update ticket status, priority and category
- Search, filter and sort tickets
- Customer management
- Ticket status history
- Customer-visible comments
- Interactive analytics and dashboard statistics
- Pagination

### Customer Dashboard

- Secure login
- View personal support tickets
- Track ticket progress
- View assigned agent details
- View status history and comments
- Search and filter personal tickets
- Profile management

---

## 🛠️ Technology Stack

| Technology | Purpose |
|------------|---------|
| HTML5 | Frontend structure |
| CSS3 | Styling and responsive design |
| JavaScript | Frontend functionality |
| Node.js | Backend development |
| Netlify Functions | Serverless REST APIs |
| Firebase Authentication | User authentication |
| Cloud Firestore | Database management |
| Chart.js | Analytics and visualization |
| Lucide Icons | User interface icons |
| Netlify | Deployment |

---

## 🔄 Ticket Workflow

```mermaid
flowchart TD
    A[Open] --> B[In Progress]
    B --> C[Awaiting Customer]
    C --> B
    B --> D[Resolved]
    C --> D
    D --> B
    D --> E[Closed]
```

### Ticket Priority

- Low
- Medium
- High
- Urgent

### Ticket Categories

- Billing
- Technical
- Account
- General

---

## 👥 User Roles and Permissions

| Functionality | Agent | Customer |
|---------------|:-----:|:--------:|
| Login and Logout | ✅ | ✅ |
| View All Tickets | ✅ | ❌ |
| View Own Tickets | ✅ | ✅ |
| Create Tickets | ✅ | ❌ |
| Update Tickets | ✅ | ❌ |
| Assign Tickets | ✅ | ❌ |
| Change Ticket Status | ✅ | ❌ |
| View Ticket History | ✅ | ✅ |
| Add Comments | ✅ | ❌ |
| View Comments | ✅ | ✅ |
| Customer Management | ✅ | ❌ |
| Analytics Dashboard | ✅ | ❌ |
| Profile Management | ✅ | ✅ |

Customers can access only their own tickets, comments and status history.

---

## 🏗️ System Architecture

```mermaid
flowchart TD
    A[Agent or Customer] --> B[Frontend - HTML CSS JavaScript]
    B --> C[Firebase Authentication]
    C --> D[Firebase ID Token]
    D --> E[Node.js REST API]
    E --> F[Token Verification]
    F --> G[Role-Based Authorization]
    G --> H[(Cloud Firestore)]
    H --> E
    E --> B
```

The frontend communicates with REST APIs through the JavaScript Fetch API. Firebase Authentication handles user authentication, while Netlify Functions handle backend operations, authorization and database access.

---

## 📂 Project Structure

```text
ticketflow/
│
├── public/
│   ├── index.html
│   ├── agent-dashboard.html
│   ├── customer-dashboard.html
│   ├── tickets.html
│   ├── create-ticket.html
│   ├── ticket-details.html
│   ├── customers.html
│   ├── analytics.html
│   ├── profile.html
│   ├── css/
│   ├── js/
│   └── assets/
│
├── netlify/
│   ├── functions/
│   │   └── api.mjs
│   └── lib/
│
├── scripts/
│   ├── seed.mjs
│   └── create-agent.mjs
│
├── tests/
├── .env.example
├── .gitignore
├── firebase.json
├── firestore.rules
├── firestore.indexes.json
├── netlify.toml
├── package.json
├── package-lock.json
└── README.md
```

---

## 🗄️ Database Structure

Cloud Firestore is used to store application data.

| Collection | Description |
|------------|-------------|
| users | User information and roles |
| tickets | Support ticket details |
| tickets/{id}/history | Ticket status change history |
| tickets/{id}/comments | Customer-visible comments |
| counters | Sequential ticket number generation |

### Ticket Information

Each ticket contains the following information.

- Ticket Number
- Title
- Description
- Customer ID
- Customer Name
- Customer Email
- Priority
- Status
- Category
- Assigned Agent
- Created By
- Created Date
- Updated Date
- Resolved Date
- Closed Date

Firebase Authentication UIDs are used to maintain relationships between users, customers, agents and tickets.

---

## 🔌 REST API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/auth/register` | Register customer profile |
| GET | `/api/me` | Retrieve current user |
| PATCH | `/api/me` | Update user profile |
| GET | `/api/dashboard` | Retrieve dashboard statistics |
| GET | `/api/tickets` | Retrieve tickets |
| POST | `/api/tickets` | Create a ticket |
| GET | `/api/tickets/:id` | Retrieve ticket details |
| PATCH | `/api/tickets/:id` | Update a ticket |
| GET | `/api/tickets/:id/history` | Retrieve status history |
| GET | `/api/tickets/:id/comments` | Retrieve comments |
| POST | `/api/tickets/:id/comments` | Add a comment |
| GET | `/api/agents` | Retrieve agents |
| GET | `/api/customers` | Retrieve customers |
| POST | `/api/customers` | Create a customer |
| GET | `/api/customers/:id` | Retrieve customer details |
| GET | `/api/customers/:id/tickets` | Retrieve customer tickets |
| GET | `/api/analytics` | Retrieve analytics |

Protected API requests require a valid Firebase ID token.

```http
Authorization: Bearer <Firebase-ID-Token>
```

---

## ⚙️ Installation and Local Setup

### Prerequisites

- Node.js 18 or higher (supported LTS recommended)
- npm
- Git
- Firebase account

### 1. Clone the Repository

```bash
git clone https://github.com/YOUR_USERNAME/ticketflow-support-tracker.git

cd ticketflow-support-tracker
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Configure Firebase

1. Create a project in the [Firebase Console](https://console.firebase.google.com/).
2. Enable Email/Password Authentication.
3. Create a Cloud Firestore database.
4. Register a Firebase Web Application.
5. Add the Firebase web configuration to `public/js/firebase-config.js`.
6. Generate Firebase Admin SDK service account credentials.
7. Add localhost to Firebase Authentication authorized domains.

### 4. Configure Environment Variables

Create a `.env` file in the root directory using `.env.example`.

```env
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_CLIENT_EMAIL=your_service_account_email
FIREBASE_PRIVATE_KEY="your_private_key"

SEED_AGENT_PASSWORD=your_agent_password
SEED_CUSTOMER_PASSWORD=your_customer_password
```

Never commit actual environment variables, private keys or service account credentials to GitHub.

### 5. Configure Firestore Rules and Indexes

Use a dedicated Firebase project for this application.

```bash
npx firebase-tools login

npx firebase-tools deploy --only firestore:rules,firestore:indexes --project YOUR_PROJECT_ID
```

### 6. Generate Demo Data

```bash
npm run seed
```

The seed script creates sample agents, customers, support tickets, comments and ticket history.

### 7. Start the Application

```bash
npm run dev
```

Open the application in your browser.

```text
http://localhost:8888
```

---

## 🧪 Testing

Run the automated backend tests using:

```bash
npm test
```

### Manual Testing Checklist

- User authentication and logout
- Role-based access control
- Ticket creation and updates
- Ticket assignment
- Ticket filtering and searching
- Customer data isolation
- Status change history
- Comments and pagination
- Analytics and dashboard statistics
- Responsive design

---

## 🔐 Authentication and Security

- Firebase Email and Password Authentication
- Firebase ID token verification
- Backend role-based authorization
- Customer ticket ownership validation
- Server-side input validation
- Restricted direct Firestore access
- Environment-based credential management
- Protected API endpoints
- Password reset functionality

All ticket-related database operations are handled through authenticated backend APIs.

---

## 📊 Bonus Features

- **Status History:** Tracks ticket status changes with timestamps and agent information.
- **Comments:** Allows agents to provide customer-visible updates.
- **Analytics:** Visualizes ticket distribution, workload and resolution trends.
- **Pagination:** Organizes ticket records into manageable pages.

---

## 🎯 Design Decisions and Trade-offs

### Vanilla JavaScript

Vanilla JavaScript keeps the frontend lightweight and reduces unnecessary framework dependencies.

### Firebase Authentication

Firebase Authentication simplifies user authentication, password management and session handling.

### Cloud Firestore

Firestore provides flexible document-based data storage and simplifies relationships between users and support tickets.

### Netlify Functions

Serverless functions allow the frontend and backend to be deployed together without maintaining a dedicated application server.

### Server-Side Filtering

Ticket searching, filtering and pagination are handled on the backend. The current implementation processes up to 1,000 recent authorized tickets per request to keep the search implementation manageable.

### Role-Based Access Control

User permissions are validated on the backend to protect customer information and prevent unauthorized ticket modifications.

---

## 🌐 Deployment

The application is deployed on Netlify.

### Deployment Steps

1. Push the project to GitHub.
2. Import the repository into Netlify.
3. Configure the Firebase Admin environment variables.
4. Verify the Netlify build configuration.
5. Add the deployed domain to Firebase Authentication authorized domains.
6. Deploy and verify the application.

### Netlify Configuration

| Configuration | Value |
|---------------|-------|
| Publish Directory | `public` |
| Functions Directory | `netlify/functions` |
| Local Development Port | `8888` |

**Live Application:** https://ticketflowx.netlify.app/

---

## 🔮 Future Improvements

- Real-time ticket notifications
- Email notifications for ticket updates
- Advanced full-text search
- File attachment support
- Automated ticket assignment
- SLA monitoring and escalation
- Customer ticket creation
- Customer feedback and ratings
- CSV and PDF report generation
- Enhanced automated testing

---

## 📌 Project Summary

TicketFlow demonstrates full-stack web development concepts including REST API development, authentication, authorization, database design, serverless architecture and responsive user interface development.

The application provides a centralized platform for managing customer support requests from initial creation to final resolution.
