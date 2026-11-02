import React, { useState, useRef } from 'react';
import { useNavigate } from 'react-router-dom';

export const POSITIONS_DATA = {
  teaching: [
    {
      id: 'scse',
      name: 'SCHOOL OF COMPUTER SCIENCE ENGINEERING & APPLICATIONS',
      faculty: 'Faculty of Engineering & Technology',
      about: 'Offers B.Tech., M.Tech., M.Sc. and MCA programs in Computer Science & Engineering, Quantum Computing, Computational Mathematics, and Computer Applications.',
      departments: [
        'Department of Computer Science & Engineering',
        'Department of Computer Applications'
      ],
      programs: [
        'B.Tech. - Computer Science and Engineering (CSE)',
        'M.Tech. - Computer Science (Quantum Computing)',
        'M.Sc. - Computational Mathematics',
        'B.C.A. (Hons.)',
        'MCA'
      ],
      roles: ['Professor', 'Associate Professor', 'Assistant Professor', 'Adjunct Professor'],
      qualifications: [
        'Ph.D. in Computer Science / IT or a relevant discipline',
        'B.E./B.Tech and M.E./M.Tech with First Class throughout',
        'NET/SET qualified (for Assistant Professor, where applicable)',
        'As per UGC / AICTE norms'
      ],
      experience: ['Assistant Professor: 0–5 years', 'Associate Professor: min. 8 years', 'Professor: min. 10 years with research publications'],
      skills: ['Research publications in SCI/Scopus journals', 'Experience in funded projects preferred', 'Strong teaching & mentoring ability'],
      link: '/apply?type=TEACHING&faculty=School%20of%20Computer%20Science%20Engineering%20%26%20Applications'
    },
    {
      id: 'sce',
      name: 'SCHOOL OF CONTINUING EDUCATION',
      faculty: 'Faculty of Engineering & Technology',
      about: 'Delivers professional engineering education in Electrical, Mechanical, and cutting-edge Electric Vehicles & Smart Manufacturing domains.',
      departments: [
        'Department of Electrical Engineering',
        'Department of Mechanical Engineering',
        'Department of Electric Vehicles Engineering'
      ],
      programs: [
        'B.Tech. - Electrical Engineering (EE)',
        'B.Tech. - Mechanical Engineering (ME)',
        'M.Tech. - Electric Vehicles',
        'M.Tech. - Smart Manufacturing'
      ],
      roles: ['Professor', 'Associate Professor', 'Assistant Professor', 'Adjunct Professor'],
      qualifications: ['Ph.D. / M.Tech with First Class in relevant branch', 'As per AICTE/UGC norms'],
      experience: ['0–10 years depending on cadre'],
      skills: ['Core engineering domain expertise', 'Lab & simulation tools', 'Industry-academia collaboration'],
      link: '/apply?type=TEACHING&faculty=School%20of%20Continuing%20Education'
    },
    {
      id: 'semr',
      name: 'SCHOOL OF ENGINEERING, MANAGEMENT & RESEARCH',
      faculty: 'Faculty of Engineering & Technology',
      about: 'Offers specialized programs in Semiconductor, Mechanical, Civil, and Chemical Engineering with a research-driven pedagogy.',
      departments: [
        'Department of Semiconductor Engineering',
        'Department of Mechanical Engineering',
        'Department of Civil Engineering',
        'Department of Chemical Engineering'
      ],
      programs: [
        'B.Tech. - Semiconductor Engineering (SCE)',
        'B.Tech. - Mechanical Engineering (ME)',
        'B.Tech. - Civil Engineering (CE)',
        'B.Tech. - Chemical Engineering (CME)'
      ],
      roles: ['Professor', 'Associate Professor', 'Assistant Professor', 'Adjunct Professor'],
      qualifications: ['Ph.D. / M.Tech in relevant discipline', 'AICTE/UGC norms applicable'],
      experience: ['0–10 years depending on cadre'],
      skills: ['Applied engineering research', 'Industry linkages', 'Curriculum development'],
      link: '/apply?type=TEACHING&faculty=School%20of%20Engineering%2C%20Management%20%26%20Research'
    },
    {
      id: 'sob',
      name: 'SCHOOL OF BIOSCIENCES & BIOENGINEERING',
      faculty: 'Faculty of Engineering & Technology',
      about: 'Interdisciplinary research-driven school covering Biotechnology, Bioengineering, Life Sciences, Forensic Sciences, Physics, Chemistry, and Mathematics.',
      departments: [
        'Department of Biotechnology',
        'Department of Bioengineering',
        'Department of Life Sciences',
        'Department of Forensic Sciences',
        'Department of Physics',
        'Department of Chemistry',
        'Department of Mathematics'
      ],
      programs: [
        'M.Sc. - Medical Biotechnology',
        'B.Tech. - Bioengineering',
        'M.Sc. - Medicinal Chemistry',
        'B.Sc. - Forensic Sciences (FS)'
      ],
      roles: ['Professor', 'Associate Professor', 'Assistant Professor', 'Post-Doctoral Fellow'],
      qualifications: ['Ph.D. in Life Sciences / Biotechnology / Bioengineering', 'Post-doctoral experience preferred'],
      experience: ['As per UGC norms for each cadre'],
      skills: ['Wet-lab expertise', 'Grant writing', 'Publications in high-impact journals'],
      link: '/apply?type=TEACHING&faculty=School%20of%20Biosciences%20%26%20Bioengineering'
    },
    {
      id: 'scm',
      name: 'SCHOOL OF COMMERCE & MANAGEMENT',
      faculty: 'Faculty of Commerce & Business Management',
      about: 'Delivers BBA (Hons.), MBA – Digital Business, and MBA – Executive programs focused on analytics, digital innovation, marketing, HR, and leadership.',
      departments: [
        'Department of Business Management'
      ],
      programs: [
        'BBA (Hons.)',
        'MBA - Digital Business',
        'MBA - Executive'
      ],
      roles: ['Professor', 'Associate Professor', 'Assistant Professor', 'Adjunct Professor'],
      qualifications: ['Ph.D. in Management or related area', 'MBA / PGDM with First Class', 'NET/SET (as per UGC norms)'],
      experience: ['2–10 years of teaching / industry / research experience depending on level'],
      skills: ['Case-based teaching', 'Corporate consulting exposure', 'Research & publications'],
      link: '/apply?type=TEACHING&faculty=School%20of%20Commerce%20%26%20Management'
    },
    {
      id: 'smj',
      name: 'SCHOOL OF MEDIA & JOURNALISM',
      faculty: 'Faculty of Design, Media & Communication',
      about: 'Prepares media professionals in journalism, digital news production, mass communication, and contemporary public affairs reporting.',
      departments: [
        'Department of Journalism & Mass Communication'
      ],
      programs: [
        'B.A.J. - Journalism & Mass Communication (Hons.)',
        'M.A. - Journalism & Mass Communication'
      ],
      roles: ['Professor', 'Associate Professor', 'Assistant Professor'],
      qualifications: ["Master's in Journalism / Mass Communication", 'Ph.D. preferred / NET qualified'],
      experience: ['3+ years industry or academic experience in media production'],
      skills: ['Digital media production', 'Broadcasting & editing', 'Journalistic writing'],
      link: '/apply?type=TEACHING&faculty=School%20of%20Media%20%26%20Journalism'
    },
    {
      id: 'sod',
      name: 'SCHOOL OF DESIGN',
      faculty: 'Faculty of Design, Media & Communication',
      about: 'Fosters creative design thinking, sustainable design, visual communication, user experience, and product design.',
      departments: [
        'Department of Design'
      ],
      programs: [
        'B.Design'
      ],
      roles: ['Professor', 'Associate Professor', 'Assistant Professor'],
      qualifications: ['B.Des + M.Des / MFA from NID/IIT/reputed institution', 'Strong portfolio required'],
      experience: ['As per UGC norms for academic & professional practice'],
      skills: ['Studio teaching', 'Design & UX software proficiency', 'Portfolio review & mentoring'],
      link: '/apply?type=TEACHING&faculty=School%20of%20Design'
    },
    {
      id: 'saac',
      name: 'SCHOOL OF APPLIED ARTS & CRAFTS',
      faculty: 'Faculty of Humanities & Sciences',
      about: 'Excellence in visual arts, fine arts, painting, applied crafts, and creative studio practices with a BFA (Bachelor of Fine Arts) program.',
      departments: [
        'Department of Fine Arts'
      ],
      programs: [
        'Bachelor of Fine Arts (BFA)'
      ],
      roles: ['Professor', 'Associate Professor', 'Assistant Professor'],
      qualifications: ['MFA / M.Vis.A or equivalent in Fine Arts', 'NET/SET preferred'],
      experience: ['2+ years studio practice or academic teaching'],
      skills: ['Studio art practice', 'Portfolio critique', 'Art history & criticism'],
      link: '/apply?type=TEACHING&faculty=School%20of%20Applied%20Arts%20%26%20Crafts'
    },
    {
      id: 'shss',
      name: 'SCHOOL OF HUMANITIES & SOCIAL SCIENCES',
      faculty: 'Faculty of Humanities & Sciences',
      about: 'Provides foundational and advanced instruction in Liberal Arts, Economics, and interdisciplinary social studies.',
      departments: [
        'Department of Liberal Arts',
        'Department of Social Sciences'
      ],
      programs: [
        'B.A. - Liberal Arts',
        'B.Sc. - Economics (Hons.)'
      ],
      roles: ['Professor', 'Associate Professor', 'Assistant Professor'],
      qualifications: ["Master's degree with min. 55% + NET/SET or Ph.D."],
      experience: ['0–5 years teaching and research experience'],
      skills: ['Interdisciplinary pedagogy', 'Academic writing', 'Student counseling'],
      link: '/apply?type=TEACHING&faculty=School%20of%20Humanities%20%26%20Social%20Sciences'
    },
    {
      id: 'sol',
      name: 'SCHOOL OF LAW',
      faculty: 'Faculty of Law',
      about: 'Comprehensive legal education with a focus on constitutional advocacy, corporate jurisprudence, and international law.',
      departments: [
        'Department of Law'
      ],
      programs: [
        'B.A. LL.B. (Hons.)',
        'B.B.A. LL.B. (Hons.)',
        'LL.B.',
        'LL.M.'
      ],
      roles: ['Professor', 'Associate Professor', 'Assistant Professor'],
      qualifications: ['LL.M. with min. 55%, NET/SET or Ph.D. in Law', 'Bar Council registration preferred'],
      experience: ['2+ years academic teaching or legal practice'],
      skills: ['Moot court coaching', 'Legal research', 'Advocacy & litigation'],
      link: '/apply?type=TEACHING&faculty=School%20of%20Law'
    }
  ],

  nonteaching: [
    {
      id: 'admin',
      name: 'UNIVERSITY ADMINISTRATION & OPERATIONS',
      about: 'Supports academic administration, student records, regulatory compliance and statutory university reporting.',
      roles: ['Deputy Registrar', 'Assistant Registrar', 'Office Superintendent', 'Administrative Executive'],
      qualifications: ["Master's degree with min. 55%", 'Knowledge of UGC / university regulations & statutory procedures'],
      experience: ['5–15 years in university / institutional administration'],
      skills: ['MS Office & ERP systems', 'Documentation & statutory compliance', 'Institutional communication'],
      link: '/apply?type=NON_TEACHING&faculty=UNIVERSITY%20ADMINISTRATION%20%26%20OPERATIONS'
    },
    {
      id: 'systems',
      name: 'SYSTEMS & IT INFRASTRUCTURE',
      about: 'Manages campus network backbone, server infrastructure, cloud systems, cyber security and IT helpdesk services.',
      roles: ['System Administrator', 'Network Engineer', 'IT Helpdesk Specialist'],
      qualifications: ['B.E./B.Tech in CS/IT / MCA / Diploma in Hardware & Networking'],
      experience: ['2–6 years managing enterprise networks and active directory'],
      skills: ['Cisco Networking', 'Linux & Windows Server Administration', 'Campus ERP Support'],
      link: '/apply?type=NON_TEACHING&faculty=SYSTEMS%20%26%20IT%20INFRASTRUCTURE'
    },
    {
      id: 'technical',
      name: 'TECHNICAL & LABORATORY SERVICES',
      about: 'Provides hands-on lab maintenance, equipment calibration and technical assistance for academic laboratories.',
      roles: ['Lab Assistant', 'Technical Instructor', 'Workshop Technician'],
      qualifications: ['B.Sc / Diploma in relevant branch or B.Tech'],
      experience: ['2–5 years in laboratory maintenance or industrial testing'],
      skills: ['Lab safety protocols', 'Equipment troubleshooting', 'Student practical guidance'],
      link: '/apply?type=NON_TEACHING&faculty=TECHNICAL%20%26%20LABORATORY%20SERVICES'
    },
    {
      id: 'finance',
      name: 'FINANCE & ACCOUNTS DEPARTMENT',
      about: 'Handles university accounting, budgeting, payroll, GST/TDS compliance and financial auditing.',
      roles: ['Accounts Officer', 'Senior Accountant', 'Audit Executive'],
      qualifications: ['M.Com / CA Inter / MBA Finance'],
      experience: ['3–8 years handling institutional finance and auditing'],
      skills: ['Tally Prime / SAP ERP', 'GST & TDS filing compliance', 'Budget forecasting & audit'],
      link: '/apply?type=NON_TEACHING&faculty=FINANCE%20%26%20ACCOUNTS%20DEPARTMENT'
    },
    {
      id: 'library',
      name: 'LIBRARY & INFORMATION SERVICES',
      about: 'Manages central digital library, e-resources, Koha LMS, journal subscriptions and archiving.',
      roles: ['Librarian', 'Assistant Librarian', 'Library Assistant'],
      qualifications: ['M.Lib.I.Sc + NET/SET or Ph.D.'],
      experience: ['As per UGC norms for university library cadres'],
      skills: ['Digital library systems', 'Koha LMS & DSpace', 'E-resource indexing'],
      link: '/apply?type=NON_TEACHING&faculty=LIBRARY%20%26%20INFORMATION%20SERVICES'
    },
    {
      id: 'branding',
      name: 'BRANDING, MEDIA & PROMOTION',
      about: 'Drives university outreach, digital marketing campaigns, social media, graphics design and public relations.',
      roles: ['Admission Counsellor', 'Marketing Executive', 'Graphic Designer', 'PR Manager'],
      qualifications: ['Graduate / MBA in Marketing / Mass Comm'],
      experience: ['1–5 years in admissions outreach or agency marketing'],
      skills: ['Student counselling', 'Social media campaigns & CRM', 'Copywriting & brand promotion'],
      link: '/apply?type=NON_TEACHING&faculty=BRANDING%2C%20MEDIA%20%26%20PROMOTION'
    },
    {
      id: 'estate',
      name: 'ESTATE & CIVIL ENGINEERING',
      about: 'Oversees campus facility management, infrastructure development, building maintenance and civil works.',
      roles: ['Estate Officer', 'Facility Manager', 'Civil Maintenance Supervisor'],
      qualifications: ['B.E. Civil / Diploma in Civil Engineering / Graduate'],
      experience: ['3–10 years in facility management or civil construction oversight'],
      skills: ['Building maintenance & MEP', 'Vendor management', 'Safety & environmental standards'],
      link: '/apply?type=NON_TEACHING&faculty=ESTATE%20%26%20CIVIL%20ENGINEERING'
    }
  ]
};

function PositionsExplorer({ category = 'teaching', title, subtitle }) {
  const navigate = useNavigate();
  const pageCat = category === 'nonteaching' ? 'nonteaching' : 'teaching';
  const currentList = POSITIONS_DATA[pageCat] || [];
  const [selectedItem, setSelectedItem] = useState(currentList[0] || null);
  const detailRef = useRef(null);

  const handleItemClick = (item) => {
    setSelectedItem(item);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      requestAnimationFrame(() => {
        setTimeout(() => {
          detailRef.current?.scrollIntoView({
            behavior: 'smooth',
            block: 'start',
          });
        }, 50);
      });
    }
  };

  const handleApplyClick = (linkUrl) => {
    if (linkUrl) {
      navigate(linkUrl);
    }
  };


  return (
    <section className="pos-section" id="open-positions" data-cat={pageCat}>
      <style>{`
        /* The whole explorer is a visible card: border + shadow, with padding so nothing touches the edge */
        .pos-section {
          background: #ffffff;
          border: 1px solid #e2e5ea;
          border-radius: 14px;
          box-shadow: 0 6px 24px rgba(15, 23, 42, 0.10), 0 1px 3px rgba(15, 23, 42, 0.06);
          padding: 40px 40px 44px;
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          width: 100%;
          box-sizing: border-box;
        }

        .pos-wrap {
          max-width: 1200px;
          margin: 0 auto;
        }

        .pos-title {
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          color: #000000;
          font-size: 44px;
          font-weight: 800;
          margin: 0 0 10px 0;
          line-height: 1.15;
        }

        .pos-sub {
          color: #111111;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.5px;
          margin: 0 0 30px 0;
          font-size: 0.95rem;
        }

        /* Two-column layout */
        .pos-grid {
          display: grid;
          grid-template-columns: 1fr 1.1fr;
          gap: 30px;
          align-items: start;
        }

        /* Left list */
        .pos-list {
          display: flex;
          flex-direction: column;
          gap: 14px;
        }

        .pos-item {
          width: 100%;
          text-align: left;
          background: #078052;
          color: #ffffff;
          border: none;
          border-radius: 6px;
          padding: 22px 28px;
          font-size: 17px;
          font-weight: 700;
          text-transform: uppercase;
          cursor: pointer;
          display: flex;
          justify-content: space-between;
          align-items: center;
          transition: all 0.25s ease;
          box-sizing: border-box;
          line-height: 1.3;
        }

        .pos-item:hover {
          color: #ffffff;
          background: #153D30;
        }

        .pos-item.active {
          background: #153D30;
          color: #ffffff;
          box-shadow: none;
        }

        .pos-item::after {
          content: '›';
          font-size: 26px;
          line-height: 1;
          opacity: 0.7;
          margin-left: 12px;
          flex-shrink: 0;
        }

        /* Right panel */
        .pos-panel {
          position: sticky;
          top: 100px;
          background: #ffffff;
          border: 1px solid #e5e5e5;
          border-radius: 8px;
          padding: 36px 40px;
          box-shadow: 0 8px 26px rgba(15, 23, 42, 0.10), 0 1px 3px rgba(15, 23, 42, 0.05);
          min-height: 420px;
          opacity: 0;
          transform: translateX(20px);
          transition: opacity 0.35s ease, transform 0.35s ease;
          box-sizing: border-box;
        }

        .pos-panel.show {
          opacity: 1;
          transform: translateX(0);
        }

        .pos-panel .empty {
          color: #999999;
          text-align: center;
          padding: 120px 20px;
          font-size: 16px;
          font-weight: 500;
          line-height: 1.6;
        }

        .pos-panel h3 {
          font-family: 'Plus Jakarta Sans', system-ui, sans-serif;
          color: #078052;
          font-size: 28px;
          font-weight: 800;
          margin: 0 0 12px 0;
          line-height: 1.25;
          padding-bottom: 8px;
          border-bottom: 1px solid #e5e5e5;
        }

        .pos-panel p {
          color: #444444;
          line-height: 1.7;
          margin: 12px 0 20px 0;
          font-size: 15px;
        }

        .pos-panel h4 {
          color: #111111;
          font-size: 14px;
          text-transform: uppercase;
          letter-spacing: 1px;
          font-weight: 800;
          margin: 22px 0 10px 0;
          padding-bottom: 6px;
          border-bottom: 1px solid #e5e5e5;
        }

        .pos-panel ul {
          margin: 0;
          padding-left: 20px;
          color: #444444;
          line-height: 1.8;
          font-size: 14px;
        }

        .pos-panel .badge-container {
          display: flex;
          flex-wrap: wrap;
          gap: 8px;
          margin-bottom: 12px;
        }

        .pos-panel .badge {
          display: inline-block;
          background: #E5EEE9;
          color: #078052;
          border: 1px solid #cfe6da;
          font-size: 12px;
          font-weight: 700;
          padding: 5px 12px;
          border-radius: 20px;
        }

        .pos-apply {
          display: inline-block;
          margin-top: 28px;
          background: #078052;
          color: #ffffff;
          border: 2px solid #078052;
          padding: 14px 32px;
          border-radius: 4px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 1px;
          text-decoration: none;
          transition: all 0.3s ease;
          cursor: pointer;
          user-select: none;
          font-size: 0.95rem;
        }

        .pos-apply:hover {
          background: #153D30;
          color: #ffffff;
          border-color: #153D30;
        }

        .pos-item { box-shadow: 0 2px 6px rgba(21,61,48, 0.18); }
        .pos-item:hover { box-shadow: 0 4px 12px rgba(21,61,48, 0.28); }

        @media (max-width: 900px) {
          .pos-section { padding: 28px 24px 32px; }
          .pos-grid {
            grid-template-columns: 1fr;
          }
          .pos-panel {
            position: static;
            min-height: auto;
            padding: 28px 26px;
          }
        }

        @media (max-width: 480px) {
          .pos-section { padding: 20px 14px 24px; border-radius: 12px; }
          .pos-title { font-size: 30px; }
          .pos-sub { font-size: 0.82rem; margin-bottom: 20px; }
          .pos-item { padding: 16px 18px; font-size: 14px; }
          .pos-panel { padding: 22px 18px; }
          .pos-panel h3 { font-size: 22px; }
          .pos-apply { display: block; text-align: center; padding: 13px 20px; }
        }
      `}</style>

      <div className="pos-wrap">
        {title && <h2 className="pos-title">{title}</h2>}
        {subtitle && <p className="pos-sub">{subtitle}</p>}

        <div className="pos-grid">
          {/* Left Column: List of Maroon Block Buttons */}
          <div className="pos-list" id="posList">
            {currentList.map((item) => (
              <button
                key={item.id || item.name}
                className={`pos-item ${selectedItem?.name === item.name ? 'active' : ''}`}
                onClick={() => handleItemClick(item)}
              >
                <span>{item.name}</span>
              </button>
            ))}
          </div>

          {/* Right Column: Sticky Detail Panel */}
          <aside ref={detailRef} className={`pos-panel ${selectedItem ? 'show' : ''}`} id="posPanel">
            {selectedItem ? (
              <div>
                <h3>{selectedItem.name}</h3>
                <p>{selectedItem.about}</p>

                <h4>Positions Available</h4>
                <div className="badge-container">
                  {selectedItem.roles.map((role, i) => (
                    <span key={i} className="badge">
                      {role}
                    </span>
                  ))}
                </div>

                <h4>Qualifications</h4>
                <ul>
                  {selectedItem.qualifications.map((q, i) => (
                    <li key={i}>{q}</li>
                  ))}
                </ul>

                <h4>Experience</h4>
                <ul>
                  {selectedItem.experience.map((e, i) => (
                    <li key={i}>{e}</li>
                  ))}
                </ul>

                <h4>Desired Skills</h4>
                <ul>
                  {selectedItem.skills.map((s, i) => (
                    <li key={i}>{s}</li>
                  ))}
                </ul>

                <button
                  className="pos-apply"
                  onClick={() => handleApplyClick(selectedItem.link)}
                >
                  Apply Now
                </button>
              </div>
            ) : (
              <div className="empty">
                Select a school / department on the left to view details, eligibility and qualifications.
              </div>
            )}
          </aside>
        </div>
      </div>
    </section>
  );
}

export default PositionsExplorer;
