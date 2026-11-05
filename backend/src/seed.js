require('dotenv').config({ path: require('path').resolve(__dirname, '../.env') });
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { PrismaClient } = require('@prisma/client');
const bcrypt = require('bcryptjs');
const { passwordPolicyError } = require('./utils/validate');
const storageService = require('./services/storageService');

const prisma = new PrismaClient();
const isProduction = process.env.NODE_ENV === 'production';
// Demo accounts and sample vacancies are for development only unless explicitly requested.
const seedSamples = process.env.SEED_SAMPLE_DATA
  ? process.env.SEED_SAMPLE_DATA === 'true'
  : !isProduction;

const DAY = 24 * 60 * 60 * 1000;

function generatedPassword() {
  const all = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';
  let value = 'Aa3!';
  while (value.length < 16) value += all[crypto.randomInt(all.length)];
  return value;
}

async function main() {
  console.log('[Seed] Starting database seeding...');

  // 1. Initial super administrator.
  // The password is only ever written when the account is first created; re-running the
  // seed (every deployment does) never resets credentials, roles or status of an existing user.
  const adminEmail = (process.env.SEED_ADMIN_EMAIL || 'admin@dypiu.edu').toLowerCase();
  const configured = process.env.SEED_ADMIN_PASSWORD;
  const placeholder = !configured || /^<.*>$/.test(configured);

  let adminUser = await prisma.user.findUnique({ where: { email: adminEmail }, include: { admin: true } });

  if (!adminUser) {
    if (isProduction && placeholder) {
      throw new Error('SEED_ADMIN_PASSWORD must be set to a strong password to create the first administrator in production.');
    }
    const initialPassword = placeholder ? generatedPassword() : configured;
    const policy = passwordPolicyError(initialPassword, adminEmail);
    if (policy) throw new Error(`SEED_ADMIN_PASSWORD rejected: ${policy}`);

    adminUser = await prisma.user.create({
      data: {
        email: adminEmail,
        password: await bcrypt.hash(initialPassword, 12),
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        admin: { create: { name: 'HR Administrator' } }
      },
      include: { admin: true }
    });
    console.log(`[Seed] Created super administrator ${adminEmail}.`);
    if (placeholder) {
      // Shown once, only in the local console, only when the operator did not choose a password.
      console.log(`[Seed] Generated initial password (change it after first login): ${initialPassword}`);
    }
  } else {
    console.log(`[Seed] Administrator ${adminEmail} already exists - credentials left unchanged.`);
    // The legacy ADMIN role is retired: the seed administrator is a Super Administrator.
    if (adminUser.role === 'ADMIN') {
      await prisma.user.update({ where: { id: adminUser.id }, data: { role: 'SUPER_ADMIN' } });
      console.log(`[Seed] Promoted ${adminEmail} from legacy ADMIN to SUPER_ADMIN.`);
    }
    if (!adminUser.admin) {
      await prisma.admin.create({ data: { userId: adminUser.id, name: 'HR Administrator' } });
    }
  }

  // 1a. Developer super administrators. Created once (and never again after an administrator deletes it); the temporary password is e-mailed to them and
  // never printed. If the e-mail cannot be sent the account is removed again so the next deploy retries.
  const developers = [
    { email: 'yashkr.tripathi@gmail.com', name: 'Yash Kumar Tripathi' },
    { email: 'nishantchaubey.kr@gmail.com', name: 'Nishant Chaubey' }
  ];
  for (const dev of developers) {
    const existing = await prisma.user.findUnique({ where: { email: dev.email }, include: { admin: true } });
    if (existing) {
      if (existing.admin && !existing.admin.tag) {
        await prisma.admin.update({ where: { userId: existing.id }, data: { tag: 'Developer' } });
      }
      continue;
    }
    // A developer account that an administrator deliberately deleted must stay deleted: every deploy runs this seed.
    const deletedOnPurpose = await prisma.auditLog.findFirst({
      where: { action: 'USER_DELETED_BY_ADMIN', OR: [{ summary: { contains: dev.email } }, { oldValue: { contains: dev.email } }] },
      select: { id: true }
    });
    if (deletedOnPurpose) {
      console.log(`[Seed] ${dev.email} was deleted by an administrator - not re-creating it.`);
      continue;
    }
    const tempPassword = generatedPassword();
    const created = await prisma.user.create({
      data: {
        email: dev.email,
        password: await bcrypt.hash(tempPassword, 12),
        role: 'SUPER_ADMIN',
        status: 'ACTIVE',
        mustChangePassword: true,
        admin: { create: { name: dev.name, tag: 'Developer' } }
      }
    });
    let sent = { success: false, error: 'not attempted' };
    try {
      const { sendStaffCredentialsEmail } = require('./services/emailService');
      sent = await sendStaffCredentialsEmail({ to: dev.email, name: dev.name, password: tempPassword, roleLabel: 'Super Administrator', tag: 'Developer' });
    } catch (err) {
      sent = { success: false, error: err.message };
    }
    if (sent.success) {
      console.log(`[Seed] Created developer super administrator ${dev.email}; login details e-mailed.`);
    } else {
      await prisma.user.delete({ where: { id: created.id } });
      console.warn(`[Seed] Could not e-mail ${dev.email} (${sent.error}); account not created, will retry on the next deploy.`);
    }
  }

  // 1b. Demo applicant (development only).
  if (seedSamples) {
    const demoEmail = (process.env.SEED_APPLICANT_EMAIL || 'demo@applicant.com').toLowerCase();
    const demoConfigured = process.env.SEED_APPLICANT_PASSWORD;
    const demoPlaceholder = !demoConfigured || /^<.*>$/.test(demoConfigured);
    const existingDemo = await prisma.user.findUnique({ where: { email: demoEmail } });

    if (!existingDemo) {
      const demoPassword = demoPlaceholder ? generatedPassword() : demoConfigured;
      await prisma.user.create({
        data: {
          email: demoEmail,
          password: await bcrypt.hash(demoPassword, 12),
          role: 'APPLICANT',
          status: 'ACTIVE',
          applicant: { create: { name: 'Demo Applicant', mobile: '9000000000' } }
        }
      });
      console.log(`[Seed] Created demo applicant ${demoEmail}.`);
      if (demoPlaceholder) console.log(`[Seed] Generated demo applicant password: ${demoPassword}`);
    }
  }

  // ─────────────────────────────────────────────────────────────────────
  // 2. APPROVED UNIVERSITY STRUCTURE - Replace old data with new official
  //    Faculty → School → Department → Program hierarchy
  // ─────────────────────────────────────────────────────────────────────
  const { APPROVED_UNIVERSITY_STRUCTURE } = require('./constants/universityStructure');

  console.log('[Seed] Seeding approved university structure...');

  // Delete obsolete schools not in the approved list
  const approvedSchoolNames = [];
  for (const fac of APPROVED_UNIVERSITY_STRUCTURE) {
    for (const sch of fac.schools) {
      approvedSchoolNames.push(sch.name);
    }
  }

  // Mark obsolete schools by renaming them (safe - keeps job references intact)
  const allExistingSchools = await prisma.school.findMany();
  for (const existing of allExistingSchools) {
    if (!approvedSchoolNames.includes(existing.name)) {
      if (!existing.name.startsWith('[ARCHIVED]')) {
        console.log(`[Seed] Renaming obsolete school: ${existing.name}`);
        await prisma.school.update({
          where: { id: existing.id },
          data: { name: `[ARCHIVED] ${existing.name}`, code: `ARCH-${existing.code || existing.id.slice(0, 6)}` }
        });
      }
    }
  }

  // Create/update approved schools, departments, and programs
  const schoolsMap = {};
  const departmentsMap = {};

  for (const fac of APPROVED_UNIVERSITY_STRUCTURE) {
    for (const schData of fac.schools) {
      // Upsert school
      let school = await prisma.school.findUnique({ where: { name: schData.name } });
      if (!school) {
        school = await prisma.school.create({
          data: {
            name: schData.name,
            code: schData.code,
            type: schData.type,
            faculty: fac.faculty,
            description: schData.description
          }
        });
        console.log(`[Seed] Created school: ${school.name}`);
      } else {
        // Update faculty & description
        await prisma.school.update({
          where: { id: school.id },
          data: { faculty: fac.faculty, description: schData.description, code: schData.code }
        });
      }
      schoolsMap[schData.name] = school;

      // Upsert departments
      for (const deptData of schData.departments) {
        let dept = await prisma.department.findFirst({
          where: { name: deptData.name, schoolId: school.id }
        });
        if (!dept) {
          dept = await prisma.department.create({
            data: { name: deptData.name, schoolId: school.id }
          });
          console.log(`[Seed]   + Department: ${dept.name}`);
        }
        const deptKey = `${deptData.name}-${schData.name}`;
        departmentsMap[deptKey] = dept;

        // Upsert programs
        for (const progName of (deptData.programs || [])) {
          const existingProg = await prisma.program.findFirst({
            where: { name: progName, departmentId: dept.id }
          });
          if (!existingProg) {
            await prisma.program.create({
              data: { name: progName, departmentId: dept.id }
            });
            console.log(`[Seed]     ~ Program: ${progName}`);
          }
        }

        // Upsert positions
        for (const posTitle of (deptData.positions || [])) {
          const cat = schData.type === 'NON_TEACHING' ? 'NON_TEACHING' : 'TEACHING';
          const existing = await prisma.position.findFirst({
            where: { title: posTitle, departmentId: dept.id }
          });
          if (!existing) {
            await prisma.position.create({
              data: { title: posTitle, category: cat, departmentId: dept.id }
            });
          }
        }
      }
    }
  }

  // Build positionsMap for sample vacancies
  const positionsMap = {};
  const allPositions = await prisma.position.findMany({ include: { department: { include: { school: true } } } });
  for (const p of allPositions) {
    const key = `${p.title}-${p.department.name}-${p.department.school?.name}`;
    positionsMap[key] = p;
  }

  // Resolve school/dept refs for sample vacancies using new approved names
  const socSchool = schoolsMap['School of Computer Science Engineering & Applications'];
  const cseDept = departmentsMap['Department of Computer Science & Engineering-School of Computer Science Engineering & Applications'];
  const asstProfCsePos = positionsMap['Assistant Professor-Department of Computer Science & Engineering-School of Computer Science Engineering & Applications'];

  const somSchool = schoolsMap['School of Commerce & Management'];
  const mgmtDept = departmentsMap['Department of Business Management-School of Commerce & Management'];
  const asstProfMgmtPos = positionsMap['Assistant Professor-Department of Business Management-School of Commerce & Management'];

  const soaSchool = schoolsMap['School of Design'];
  const designDept = departmentsMap['Department of Design-School of Design'];
  const asstProfDesignPos = positionsMap['Assistant Professor-Department of Design-School of Design'];

  const bmpSchool = schoolsMap['Branding, Media & Promotion'];
  const mediaDept = departmentsMap['Media Studio & Communications-Branding, Media & Promotion'];
  const graphicDesignerPos = positionsMap['Graphic Designer-Media Studio & Communications-Branding, Media & Promotion'];

  const adminSchool = schoolsMap['University Administration & Operations'];
  const adminDept = departmentsMap['University Administrative Services-University Administration & Operations'];
  const hrExecPos = positionsMap['HR Executive-University Administrative Services-University Administration & Operations'];

  // Current official recruitment campaign. These records are deliberately seeded in
  // production as well as development so a normal deployment publishes the supplied
  // vacancies and their original advertisement artwork without an admin re-upload.
  const copyCampaignPoster = async (sourceName, publicName) => {
    const source = path.resolve(__dirname, '../seed-assets/posters', sourceName);
    const targetDir = path.join(storageService.POSTER_ROOT, 'official-2026-11');
    const target = path.join(targetDir, publicName);
    await fs.promises.mkdir(targetDir, { recursive: true });
    await fs.promises.copyFile(source, target);
    await fs.promises.chmod(target, 0o640).catch(() => {});
    return `/uploads/posters/official-2026-11/${publicName}`;
  };

  const registrarPoster = await copyCampaignPoster('registrar.jpeg', 'registrar.jpeg');
  const financePoster = await copyCampaignPoster('cfo-and-senior-purchase-officer.jpeg', 'cfo-and-senior-purchase-officer.jpeg');
  const hrHeadPoster = await copyCampaignPoster('head-human-resource.jpeg', 'head-human-resource.jpeg');
  const campaignOpeningDate = new Date('2026-11-01T18:30:00.000Z');
  const campaignDeadline = new Date('2026-11-30T18:29:59.999Z');
  const registrarDept = departmentsMap['Registrar & Secretarial Office-University Administration & Operations'];
  const financeSchool = schoolsMap['Finance & Accounts'];
  const financeDept = departmentsMap['Finance & Accounts Department-Finance & Accounts'];

  const currentVacancies = [
    {
      vacancyNumber: 'VAC-2026-REGISTRAR',
      position: 'Registrar',
      type: 'NON_TEACHING',
      department: 'Registrar & Secretarial Office',
      schoolId: adminSchool?.id,
      departmentId: registrarDept?.id,
      positionId: null,
      employmentType: 'Full Time',
      numPositions: 1,
      qualification: "Master's degree with at least 55% marks or an equivalent grade, as per UGC norms.",
      experience: '15 years as an Assistant Professor at Academic Level 11 or above; or 8 years at Academic Level 12 or above, including as Associate Professor, with 3 years in educational administration; or 15 years of administrative experience including 8 years as Deputy Registrar or an equivalent post. Comparable experience in a research establishment or another higher-education institution is also eligible.',
      skills: 'University administration, statutory compliance, academic governance, institutional leadership',
      description: 'DY Patil International University invites applications for the position of Registrar. Interested candidates may submit an updated resume through the recruitment portal or share it with careers@dypiu.ac.in.',
      salaryScale: 'As per university norms',
      location: 'Akurdi, Pune',
      openingDate: campaignOpeningDate,
      deadline: campaignDeadline,
      requiredDocuments: 'Updated CV/resume, educational certificates, experience certificates, and supporting documents',
      eligibilityCriteria: 'Applicants must satisfy the qualification and one of the experience pathways stated in the official advertisement.',
      posterUrl: registrarPoster,
      status: 'PUBLISHED',
      createdBy: adminUser.id
    },
    {
      vacancyNumber: 'VAC-2026-CFO',
      position: 'Chief Finance Officer',
      type: 'NON_TEACHING',
      department: 'Finance & Accounts',
      schoolId: financeSchool?.id,
      departmentId: financeDept?.id,
      positionId: null,
      employmentType: 'Full Time',
      numPositions: 1,
      qualification: 'Post-graduate degree in Finance, Accounting, Economics, Business, or a related discipline. CA, CPA, ACCA, CFA, or an equivalent professional qualification is preferred.',
      experience: '10+ years of senior financial leadership experience, preferably in complex, regulated, international, higher-education, public-sector, or large institutional environments. Experience in strategy, governance, budgeting, risk, compliance, reporting, taxation, capital projects, and cross-border operations is desirable.',
      skills: 'Financial strategy, governance, budgeting, risk management, compliance, taxation, stakeholder management',
      description: 'Lead the university finance function with responsibility for financial strategy, governance, budgeting, risk management, compliance, reporting, and institutional financial stewardship. Candidates may also share an updated resume with careers@dypiu.ac.in.',
      salaryScale: 'As per university norms',
      location: 'Akurdi, Pune',
      openingDate: campaignOpeningDate,
      deadline: campaignDeadline,
      requiredDocuments: 'Updated CV/resume, educational and professional qualification certificates, and experience certificates',
      eligibilityCriteria: 'High integrity, sound judgement, strong analytical ability, and the ability to work effectively across cultures and jurisdictions.',
      posterUrl: financePoster,
      status: 'PUBLISHED',
      createdBy: adminUser.id
    },
    {
      vacancyNumber: 'VAC-2026-SPO',
      position: 'Senior Purchase Officer',
      type: 'NON_TEACHING',
      department: 'Finance & Accounts',
      schoolId: financeSchool?.id,
      departmentId: financeDept?.id,
      positionId: null,
      employmentType: 'Full Time',
      numPositions: 1,
      qualification: 'Graduate or post-graduate degree in any discipline from a recognized university.',
      experience: 'Minimum 10+ years of relevant experience in purchasing, procurement, vendor management, or supply-chain operations. Experience in a university, educational institution, or large organization is preferred.',
      skills: 'Negotiation, procurement, vendor management, supply-chain operations, MS Office, ERP procurement systems',
      description: 'Manage procurement operations, vendor relationships, purchasing controls, and supply-chain coordination for the university. Candidates may also share an updated resume with careers@dypiu.ac.in.',
      salaryScale: 'As per university norms',
      location: 'Akurdi, Pune',
      openingDate: campaignOpeningDate,
      deadline: campaignDeadline,
      requiredDocuments: 'Updated CV/resume, educational certificates, and experience certificates',
      eligibilityCriteria: 'Strong negotiation, analytical, communication, and vendor-management skills with proficiency in MS Office and ERP-based procurement systems.',
      posterUrl: financePoster,
      status: 'PUBLISHED',
      createdBy: adminUser.id
    },
    {
      vacancyNumber: 'VAC-2026-HRHEAD',
      position: 'Head Human Resource',
      type: 'NON_TEACHING',
      department: 'University Administration & Operations',
      schoolId: adminSchool?.id,
      departmentId: adminDept?.id,
      positionId: null,
      employmentType: 'Full Time',
      numPositions: 1,
      qualification: 'MBA in Human Resources or a related field. Candidates with an educational-institution background are strongly preferred.',
      experience: 'Minimum 15 years of overall experience in Human Resources, including at least 5 years in a Head HR role for a mid- to large-sized organization. Educational or institutional HR experience is highly preferred.',
      skills: 'Labour-law compliance, HR policy, payroll management, HR analytics, data-driven decision-making, leadership, strategic planning',
      description: 'DY Patil International University invites applications for the leadership role of Head Human Resource. Apply through the recruitment portal; the original campaign form is available at forms.gle/mULnVUf4xnpu6itP7.',
      salaryScale: 'As per university norms',
      location: 'Akurdi, Pune, Maharashtra',
      openingDate: campaignOpeningDate,
      deadline: campaignDeadline,
      requiredDocuments: 'Updated CV/resume, MBA or related qualification certificate, and experience certificates',
      eligibilityCriteria: 'In-depth knowledge of labour laws and compliance, HR policies, payroll, analytics, leadership, and strategic planning.',
      posterUrl: hrHeadPoster,
      status: 'PUBLISHED',
      createdBy: adminUser.id
    }
  ];

  console.log('[Seed] Publishing current official vacancies...');
  for (const vacancy of currentVacancies) {
    await prisma.job.upsert({
      where: { vacancyNumber: vacancy.vacancyNumber },
      create: vacancy,
      update: vacancy
    });
    console.log(`[Seed] Published vacancy: ${vacancy.vacancyNumber} - ${vacancy.position}`);
  }

  const sampleVacancies = [
    {
      vacancyNumber: 'VAC-2026-001',
      position: 'Assistant Professor – Computer Science & Engineering',
      type: 'TEACHING',
      department: 'School of Computer Science Engineering & Applications',
      schoolId: socSchool?.id,
      departmentId: cseDept?.id,
      positionId: asstProfCsePos?.id,
      employmentType: 'Full Time',
      numPositions: 3,
      qualification: 'Ph.D. in Computer Science & Engineering or M.Tech with First Class.',
      experience: '2 to 5 years teaching or industry research experience.',
      skills: 'Python, Machine Learning, Web Technologies, Database Systems',
      description: 'Responsible for conducting lectures, mentoring undergraduate projects, curriculum updating, and active research publication.',
      salaryScale: 'As per 7th Pay Commission Scale',
      location: 'Pune',
      openingDate: new Date(Date.now() - 7 * DAY),
      deadline: new Date(Date.now() + 45 * DAY),
      requiredDocuments: 'CV, Educational Marksheets, Degree Certificates, Ph.D. Award Letter',
      eligibilityCriteria: 'Ph.D. mandatory or M.Tech with NET/SET qualification.',
      status: 'PUBLISHED',
      createdBy: adminUser.id
    },
    {
      vacancyNumber: 'VAC-2026-002',
      position: 'Assistant Professor – Business Management',
      type: 'TEACHING',
      department: 'School of Commerce & Management',
      schoolId: somSchool?.id,
      departmentId: mgmtDept?.id,
      positionId: asstProfMgmtPos?.id,
      employmentType: 'Full Time',
      numPositions: 2,
      qualification: 'MBA/PGDM with First Class and Ph.D. in Management.',
      experience: '3+ years of academic teaching in reputed management institutions.',
      skills: 'Marketing Analytics, Financial Modeling, Strategic Management',
      description: 'Engage MBA students through case-based teaching methods, supervise industry internships, and facilitate placement mentorship.',
      salaryScale: 'As per 7th Pay Commission scale',
      location: 'Pune',
      openingDate: new Date(Date.now() - 7 * DAY),
      deadline: new Date(Date.now() + 45 * DAY),
      requiredDocuments: 'Resume, MBA Passing Certificate, Ph.D. Degree, Experience Letters',
      eligibilityCriteria: 'Minimum 2 Scopus indexed publication papers.',
      status: 'PUBLISHED',
      createdBy: adminUser.id
    },
    {
      vacancyNumber: 'VAC-2026-003',
      position: 'Assistant Professor – Design',
      type: 'TEACHING',
      department: 'School of Design',
      schoolId: soaSchool?.id,
      departmentId: designDept?.id,
      positionId: asstProfDesignPos?.id,
      employmentType: 'Full Time',
      numPositions: 1,
      qualification: 'M.Des / Master in Design or equivalent from NID/IIT/reputed institute.',
      experience: '2+ years teaching or professional studio experience.',
      skills: 'UI/UX Design, Adobe Creative Suite, Figma, Product Prototyping',
      description: 'Guide studio design projects, conduct workshops on digital prototyping, and evaluate student design portfolios.',
      salaryScale: 'Commensurate with experience & industry portfolio',
      location: 'Pune',
      openingDate: new Date(Date.now() - 7 * DAY),
      deadline: new Date(Date.now() + 45 * DAY),
      requiredDocuments: 'CV, Portfolio PDF / Link, Degree Certificates',
      eligibilityCriteria: 'Strong digital portfolio demonstrating end-to-end design projects.',
      status: 'PUBLISHED',
      createdBy: adminUser.id
    },
    {
      vacancyNumber: 'VAC-2026-004',
      position: 'Graphic Designer',
      type: 'NON_TEACHING',
      department: 'Branding, Media & Promotion',
      schoolId: bmpSchool?.id,
      departmentId: mediaDept?.id,
      positionId: graphicDesignerPos?.id,
      employmentType: 'Full Time',
      numPositions: 1,
      qualification: 'Degree/Diploma in Graphic Design, Applied Art, or Fine Arts.',
      experience: '2 to 4 years of hands-on branding design experience.',
      skills: 'Photoshop, Illustrator, InDesign, Social Media Creatives, Banner Layouts',
      description: 'Design official university marketing collateral, event posters, social media banners, newsletter templates, and branding assets.',
      salaryScale: 'Rs. 35,000 - 45,000 per month',
      location: 'Pune',
      openingDate: new Date(Date.now() - 7 * DAY),
      deadline: new Date(Date.now() + 45 * DAY),
      requiredDocuments: 'Resume, Creative Portfolio (Behance / Drive link), ID Proofs',
      eligibilityCriteria: 'Proven portfolio in print and digital design layout.',
      status: 'PUBLISHED',
      createdBy: adminUser.id
    },
    {
      vacancyNumber: 'VAC-2026-005',
      position: 'HR Executive',
      type: 'NON_TEACHING',
      department: 'University Administration & Operations',
      schoolId: adminSchool?.id,
      departmentId: adminDept?.id,
      positionId: hrExecPos?.id,
      employmentType: 'Full Time',
      numPositions: 1,
      qualification: 'MBA in HR / Post Graduate Diploma in Human Resource Management.',
      experience: '2+ years in recruitment, onboarding, and attendance management.',
      skills: 'Recruitment screening, HRIS, Interpersonal Communication, Leave Audit',
      description: 'Coordinate end-to-end faculty and staff recruitment processing, issue appointment letters, maintain HR personnel files.',
      salaryScale: 'Rs. 30,000 - 40,000 per month',
      location: 'Pune',
      openingDate: new Date(Date.now() - 7 * DAY),
      deadline: new Date(Date.now() + 45 * DAY),
      requiredDocuments: 'Resume, PG Degree, Experience Certificate',
      eligibilityCriteria: 'Proficiency in MS Office and university HR procedures.',
      status: 'PUBLISHED',
      createdBy: adminUser.id
    },
    {
      vacancyNumber: 'VAC-2026-006',
      position: 'Senior Architect',
      type: 'NON_TEACHING',
      department: 'Estate & Civil Engineering',
      schoolId: schoolsMap['Estate & Civil Engineering']?.id,
      departmentId: departmentsMap['Civil Infrastructure & Planning-Estate & Civil Engineering']?.id,
      positionId: positionsMap['Senior Architect-Civil Infrastructure & Planning-Estate & Civil Engineering']?.id,
      employmentType: 'Full Time',
      numPositions: 1,
      qualification: 'B.Arch / M.Arch with Council of Architecture registration.',
      experience: '5+ years managing campus infrastructure projects.',
      skills: 'AutoCAD, Revit, Campus Master Planning, Building Approvals',
      description: 'Oversee architectural designs for new campus buildings, monitor contractor execution, and manage space allocation.',
      salaryScale: 'Consolidated Rs. 60,000 - 75,000 per month',
      location: 'Pune',
      openingDate: new Date(Date.now() - 7 * DAY),
      deadline: new Date(Date.now() + 45 * DAY),
      requiredDocuments: 'Resume, B.Arch Degree, CoA Registration Certificate',
      eligibilityCriteria: 'COA Registration mandatory.',
      status: 'DRAFT',
      createdBy: adminUser.id
    }
  ];

  console.log(seedSamples ? '[Seed] Inserting sample vacancies...' : '[Seed] Skipping sample vacancies (production).');
  for (const v of seedSamples ? sampleVacancies : []) {
    const existing = await prisma.job.findUnique({
      where: { vacancyNumber: v.vacancyNumber }
    });

    if (!existing) {
      await prisma.job.create({ data: v });
      console.log(`[Seed] Created vacancy: ${v.vacancyNumber} - ${v.position} (${v.status})`);
    } else {
      console.log(`[Seed] Vacancy ${v.vacancyNumber} already exists. Skipping.`);
    }
  }

  // 6. Seed Sample Vacancy Interest records
  const sampleInterests = [
    {
      name: 'Aarav Sharma',
      email: 'aarav.sharma@example.com',
      mobile: '9876543210',
      schoolId: socSchool?.id,
      interestedPosition: 'Assistant Professor – Computer Science & Engineering',
      category: 'TEACHING',
      message: 'Interested in AI & Data Science teaching roles.',
      status: 'PENDING'
    },
    {
      name: 'Priya Verma',
      email: 'priya.verma@example.com',
      mobile: '9812345678',
      schoolId: bmpSchool?.id,
      interestedPosition: 'Graphic Designer',
      category: 'NON_TEACHING',
      message: 'Looking for digital design positions.',
      status: 'PENDING'
    }
  ];

  for (const item of seedSamples ? sampleInterests : []) {
    const existing = await prisma.vacancyInterest.findFirst({
      where: { email: item.email, interestedPosition: item.interestedPosition }
    });

    if (!existing) {
      await prisma.vacancyInterest.create({ data: item });
      console.log(`[Seed] Created interest record for ${item.name} (${item.interestedPosition})`);
    }
  }

  // 6. Seed Default Interview Panels (Panel A, Panel B, Panel C)
  console.log('[Seed] Seeding Interview Panels (Panel A, Panel B, Panel C)...');
  const defaultPanels = [
    {
      code: 'A',
      name: 'Panel A',
      description: 'Academic & Faculty Interview Panel A',
      members: [
        { name: 'Dr. Rajiv Sharma', email: 'rajiv.sharma@dypiu.ac.in', phone: '9822011223', designation: 'Professor & Dean, Academic Affairs' },
        { name: 'Dr. Ananya Sen', email: 'ananya.sen@dypiu.ac.in', phone: '9822011224', designation: 'Associate Professor, CSE' }
      ]
    },
    {
      code: 'B',
      name: 'Panel B',
      description: 'Technical & Research Interview Panel B',
      members: [
        { name: 'Dr. Vikramaditya Joshi', email: 'vikram.joshi@dypiu.ac.in', phone: '9822011225', designation: 'Professor & HOD, Biosciences' },
        { name: 'Dr. Neha Deshmukh', email: 'neha.deshmukh@dypiu.ac.in', phone: '9822011226', designation: 'Assistant Professor, Media & Design' }
      ]
    },
    {
      code: 'C',
      name: 'Panel C',
      description: 'Executive & Leadership Interview Panel C',
      members: [
        { name: 'Dr. Suresh Kulkarni', email: 'suresh.kulkarni@dypiu.ac.in', phone: '9822011227', designation: 'Professor & Director, Research' },
        { name: 'Ms. Sneha Patil', email: 'sneha.patil@dypiu.ac.in', phone: '9822011228', designation: 'Deputy Registrar, Administration' }
      ]
    },
    {
      code: 'TEST',
      name: 'Test Panel',
      description: 'Test panel for email verification and end-to-end testing',
      members: [
        { name: 'Nishant Chaubey (Admin)', email: 'nishantchaubey8004@gmail.com', phone: '8004424241', designation: 'Portal Administrator' }
      ]
    }
  ];

  // Panel A/B/C are structure and always exist. Their people (and the TEST panel) are demo data: development only.
  const panelsToSeed = seedSamples ? defaultPanels : defaultPanels.filter((p) => p.code !== 'TEST').map((p) => ({ ...p, members: [] }));

  for (const pData of panelsToSeed) {
    const { members, ...panelFields } = pData;
    let panel = await prisma.interviewPanel.findUnique({
      where: { code: panelFields.code }
    });

    if (!panel) {
      panel = await prisma.interviewPanel.create({
        data: panelFields
      });
      console.log(`[Seed] Created ${panel.name} (${panel.code})`);
    }

    if (members && members.length > 0) {
      for (const m of members) {
        const existingMember = await prisma.panelMember.findUnique({
          where: {
            panelId_email: {
              panelId: panel.id,
              email: m.email
            }
          }
        });
        if (!existingMember) {
          await prisma.panelMember.create({
            data: {
              panelId: panel.id,
              ...m
            }
          });
          console.log(`[Seed] Added panelist ${m.name} to ${panel.name}`);
        }
      }
    }
  }

  console.log('[Seed] Database seeding completed successfully.');
}

main()
  .catch((e) => {
    console.error('[Seed] Error during seeding:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
