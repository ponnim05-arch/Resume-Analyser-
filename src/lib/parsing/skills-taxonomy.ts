/**
 * Curated skill taxonomy.
 *
 * The taxonomy powers three things:
 *  1. term extraction from job descriptions,
 *  2. exact / alias / related matching against resume evidence,
 *  3. keyword alignment scoring.
 *
 * It is intentionally explicit and inspectable rather than a black-box model.
 * Each entry: [canonical name, category, aliases, related canonical names].
 *
 * `strict` skills are matched case-sensitively (or when they appear in a skills
 * list) because the lowercase form is a common English word ("react", "go").
 */

export type SkillCategory =
  | "language"
  | "framework"
  | "data"
  | "database"
  | "cloud"
  | "devops"
  | "tool"
  | "design"
  | "business"
  | "soft"
  | "security"
  | "engineering"
  | "mobile"
  | "domain"
  | "other";

export interface SkillDef {
  name: string;
  category: SkillCategory;
  aliases: string[];
  related: string[];
  strict?: boolean;
  /** Requires a technical context word nearby (single-letter names such as R, C, Go). */
  needsContext?: boolean;
}

type RawSkill = [string, SkillCategory, string?, string?, { strict?: boolean; needsContext?: boolean }?];

const RAW: RawSkill[] = [
  // ---- Programming languages -------------------------------------------------
  ["Python", "language", "python3, python 3, py", "R, MATLAB, Pandas, NumPy"],
  ["JavaScript", "language", "js, ecmascript, es6", "TypeScript, Node.js, React"],
  ["TypeScript", "language", "ts", "JavaScript, React, Node.js"],
  ["Java", "language", "java 8, java 11, java 17, jdk", "Kotlin, Spring Boot, Android"],
  ["C++", "language", "cpp, c plus plus, cxx, c++11, c++14, c++17", "C, Rust"],
  ["C", "language", "c language, ansi c", "C++, Embedded Systems", { needsContext: true }],
  ["C#", "language", "csharp, c sharp, c# .net", ".NET, Unity"],
  ["Go", "language", "golang", "Docker, Kubernetes", { strict: true, needsContext: true }],
  ["Rust", "language", "rustlang", "C++", { strict: true }],
  ["Ruby", "language", "ruby on rails", "Rails", { strict: true }],
  ["PHP", "language", "php 8", "Laravel, WordPress"],
  ["Swift", "language", "swiftui", "iOS, Kotlin", { strict: true }],
  ["Kotlin", "language", "kt", "Android, Java", { strict: true }],
  ["Dart", "language", "", "Flutter", { strict: true }],
  ["R", "language", "r language, rstudio, r programming", "Python, Statistics, MATLAB", { strict: true, needsContext: true }],
  ["MATLAB", "language", "matlab simulink", "Python, R, Simulink", { strict: true }],
  ["Scala", "language", "", "Spark, Java"],
  ["Perl", "language", "", "Python, Bash"],
  ["SQL", "language", "structured query language, t-sql, pl/sql, plsql", "PostgreSQL, MySQL, Data Analysis"],
  ["Bash", "language", "shell scripting, shell script, sh, zsh", "Linux, Python"],
  ["HTML", "language", "html5, html 5", "CSS, Web Development"],
  ["CSS", "language", "css3, css 3", "HTML, SASS, Tailwind CSS"],
  ["SASS", "language", "scss", "CSS, Tailwind CSS"],

  // ---- Frameworks & libraries ------------------------------------------------
  ["React", "framework", "react.js, reactjs, react js", "Next.js, JavaScript, TypeScript, React Native, Redux", { strict: true }],
  ["Next.js", "framework", "nextjs, next js", "React, Vercel"],
  ["Angular", "framework", "angularjs, angular.js, angular 2+", "TypeScript, React, Vue.js", { strict: true }],
  ["Vue.js", "framework", "vue, vuejs, vue 3, nuxt", "React, Angular", { strict: true }],
  ["Svelte", "framework", "sveltekit", "React, Vue.js", { strict: true }],
  ["Node.js", "framework", "nodejs, node js", "JavaScript, Express.js, TypeScript"],
  ["Express.js", "framework", "express, expressjs", "Node.js, REST API", { strict: true }],
  ["Django", "framework", "django rest framework, drf", "Python, Flask, FastAPI", { strict: true }],
  ["Flask", "framework", "", "Python, Django, FastAPI", { strict: true }],
  ["FastAPI", "framework", "fast api", "Python, Flask, Django"],
  ["Spring Boot", "framework", "spring, spring framework, spring mvc", "Java, Kotlin, Microservices", { strict: true }],
  [".NET", "framework", "dotnet, asp.net, .net core, dotnet core", "C#, Azure"],
  ["Laravel", "framework", "", "PHP"],
  ["Rails", "framework", "ruby on rails, ror", "Ruby"],
  ["Flutter", "framework", "", "Dart, React Native", { strict: true }],
  ["React Native", "framework", "react-native", "React, Flutter, iOS, Android"],
  ["Redux", "framework", "redux toolkit", "React, JavaScript"],
  ["Tailwind CSS", "framework", "tailwind, tailwindcss", "CSS, SASS"],
  ["Bootstrap", "framework", "", "CSS, HTML"],
  ["jQuery", "framework", "", "JavaScript"],
  ["GraphQL", "framework", "graph ql", "REST API, Apollo"],
  ["REST API", "framework", "rest, restful apis, restful api, rest apis, restful services", "GraphQL, Microservices, Node.js"],
  ["gRPC", "framework", "", "Microservices, Protocol Buffers"],
  ["WebSockets", "framework", "websocket, socket.io", "Node.js, Real-Time Systems"],
  ["Microservices", "engineering", "microservice architecture, micro-services", "Docker, Kubernetes, REST API"],
  ["Vite", "tool", "vitejs", "Next.js, Webpack"],
  ["Webpack", "tool", "", "Vite, JavaScript"],

  // ---- Data, ML & AI ---------------------------------------------------------
  ["Machine Learning", "data", "ml, machine-learning", "Deep Learning, Scikit-learn, Python, Statistics"],
  ["Deep Learning", "data", "dl, neural networks", "Machine Learning, TensorFlow, PyTorch"],
  ["Artificial Intelligence", "data", "ai", "Machine Learning, LLMs, Generative AI"],
  ["Generative AI", "data", "genai, gen ai, generative artificial intelligence", "LLMs, Prompt Engineering, RAG"],
  ["LLMs", "data", "llm, large language models, large language model, gpt, openai", "Generative AI, Prompt Engineering, RAG"],
  ["Prompt Engineering", "data", "prompt design", "LLMs, Generative AI"],
  ["RAG", "data", "retrieval augmented generation, retrieval-augmented generation", "LLMs, Vector Databases"],
  ["NLP", "data", "natural language processing, text mining", "LLMs, Machine Learning, Computer Vision"],
  ["Computer Vision", "data", "cv, image processing, opencv", "Deep Learning, NLP"],
  ["TensorFlow", "data", "tf, keras", "PyTorch, Deep Learning, Machine Learning", { strict: true }],
  ["PyTorch", "data", "torch", "TensorFlow, Deep Learning, Machine Learning", { strict: true }],
  ["Keras", "data", "", "TensorFlow, PyTorch", { strict: true }],
  ["Scikit-learn", "data", "sklearn, scikit learn", "Machine Learning, Python, Pandas", { strict: true }],
  ["Pandas", "data", "", "NumPy, Python, Data Analysis", { strict: true }],
  ["NumPy", "data", "numpy", "Pandas, Python", { strict: true }],
  ["SciPy", "data", "", "NumPy, Statistics", { strict: true }],
  ["Matplotlib", "data", "", "Seaborn, Plotly, Data Visualization", { strict: true }],
  ["Seaborn", "data", "", "Matplotlib, Plotly, Data Visualization", { strict: true }],
  ["Plotly", "data", "plotly dash", "Matplotlib, Data Visualization", { strict: true }],
  ["Statistics", "data", "statistical analysis, statistical modeling, descriptive statistics", "A/B Testing, Hypothesis Testing, Regression, R"],
  ["A/B Testing", "data", "ab testing, split testing, experimentation", "Statistics, Hypothesis Testing, Product Analytics"],
  ["Hypothesis Testing", "data", "", "Statistics, A/B Testing"],
  ["Regression", "data", "linear regression, logistic regression", "Statistics, Machine Learning"],
  ["Classification", "data", "", "Machine Learning, Regression"],
  ["Clustering", "data", "k-means, kmeans", "Machine Learning"],
  ["Time Series", "data", "time series analysis, forecasting models, arima", "Forecasting, Statistics, Machine Learning"],
  ["Data Analysis", "data", "data analytics, analyzing data, data analyst", "SQL, Pandas, Excel, Data Visualization"],
  ["Data Visualization", "data", "data viz, dataviz", "Tableau, Power BI, Matplotlib, Looker"],
  ["Data Modeling", "data", "data models", "SQL, Data Warehousing, dbt"],
  ["Data Warehousing", "data", "data warehouse, data warehouses", "Snowflake, BigQuery, Redshift, ETL"],
  ["Data Engineering", "data", "data pipelines, data pipeline", "ETL, Airflow, Spark, SQL"],
  ["ETL", "data", "extract transform load, elt", "Data Engineering, Airflow, dbt"],
  ["Apache Spark", "data", "spark, pyspark", "Hadoop, Data Engineering, Databricks", { strict: true }],
  ["Hadoop", "data", "hdfs, mapreduce", "Apache Spark", { strict: true }],
  ["Kafka", "data", "apache kafka", "Data Engineering, Microservices", { strict: true }],
  ["Airflow", "data", "apache airflow", "Data Engineering, ETL", { strict: true }],
  ["dbt", "data", "data build tool", "SQL, Data Modeling, Snowflake"],
  ["Snowflake", "data", "", "BigQuery, Redshift, Data Warehousing", { strict: true }],
  ["BigQuery", "data", "big query", "Snowflake, Redshift, GCP", { strict: true }],
  ["Redshift", "data", "amazon redshift", "Snowflake, BigQuery, AWS", { strict: true }],
  ["Databricks", "data", "", "Apache Spark, Data Engineering", { strict: true }],
  ["Vector Databases", "data", "vector database, pinecone, chroma, weaviate, pgvector", "RAG, LLMs"],
  ["Power BI", "tool", "powerbi, microsoft power bi", "Tableau, Looker, Data Visualization", { strict: true }],
  ["Tableau", "tool", "", "Power BI, Looker, Data Visualization", { strict: true }],
  ["Looker", "tool", "looker studio", "Tableau, Power BI", { strict: true }],
  ["Google Analytics", "tool", "ga4, google analytics 4, ga", "Digital Marketing, SEO"],
  ["Excel", "tool", "microsoft excel, ms excel, spreadsheets, pivot tables, vlookup", "Google Sheets, Data Analysis", { strict: true }],
  ["Google Sheets", "tool", "google spreadsheets", "Excel, Data Analysis"],

  // ---- Databases -------------------------------------------------------------
  ["PostgreSQL", "database", "postgres, psql, postgresql", "MySQL, SQL, Supabase", { strict: true }],
  ["MySQL", "database", "mysql", "PostgreSQL, SQL", { strict: true }],
  ["MongoDB", "database", "mongo, nosql", "PostgreSQL, Redis, Firebase", { strict: true }],
  ["Redis", "database", "", "MongoDB, Microservices", { strict: true }],
  ["SQLite", "database", "", "SQL, PostgreSQL", { strict: true }],
  ["Oracle", "database", "oracle db, oracle database, pl/sql", "SQL Server, PostgreSQL", { strict: true }],
  ["SQL Server", "database", "mssql, microsoft sql server", "Oracle, PostgreSQL"],
  ["Cassandra", "database", "apache cassandra", "MongoDB, DynamoDB", { strict: true }],
  ["DynamoDB", "database", "amazon dynamodb", "MongoDB, AWS", { strict: true }],
  ["Elasticsearch", "database", "elastic search, opensearch", "MongoDB, Search"],
  ["Firebase", "database", "firestore, firebase auth", "Supabase, MongoDB", { strict: true }],
  ["Supabase", "database", "", "Firebase, PostgreSQL", { strict: true }],

  // ---- Cloud & DevOps --------------------------------------------------------
  ["AWS", "cloud", "amazon web services, aws cloud", "Azure, GCP, Cloud Computing", { strict: true }],
  ["Azure", "cloud", "microsoft azure, azure cloud", "AWS, GCP, Cloud Computing", { strict: true }],
  ["GCP", "cloud", "google cloud, google cloud platform, gcp cloud", "AWS, Azure, Cloud Computing", { strict: true }],
  ["Cloud Computing", "cloud", "cloud infrastructure, cloud services, cloud platforms", "AWS, Azure, GCP"],
  ["Heroku", "cloud", "", "AWS, Vercel", { strict: true }],
  ["Vercel", "cloud", "", "Netlify, Next.js", { strict: true }],
  ["Netlify", "cloud", "", "Vercel", { strict: true }],
  ["Cloudflare", "cloud", "cloudflare workers", "AWS, Networking", { strict: true }],
  ["AWS Lambda", "cloud", "lambda, serverless functions", "AWS, Serverless"],
  ["EC2", "cloud", "amazon ec2", "AWS"],
  ["S3", "cloud", "amazon s3, aws s3", "AWS, Cloud Storage"],
  ["Docker", "devops", "containerization, containers", "Kubernetes, CI/CD", { strict: true }],
  ["Kubernetes", "devops", "k8s, kubernets", "Docker, Terraform, Microservices", { strict: true }],
  ["Terraform", "devops", "infrastructure as code, iac", "Ansible, Kubernetes, AWS", { strict: true }],
  ["Ansible", "devops", "", "Terraform, Linux", { strict: true }],
  ["CI/CD", "devops", "ci cd, continuous integration, continuous delivery, continuous deployment", "Jenkins, GitHub Actions, GitLab CI"],
  ["Jenkins", "devops", "", "CI/CD, GitHub Actions", { strict: true }],
  ["GitHub Actions", "devops", "gh actions", "CI/CD, GitHub"],
  ["GitLab CI", "devops", "gitlab ci/cd", "CI/CD, GitLab"],
  ["Linux", "devops", "unix, ubuntu, centos, rhel", "Bash, Docker", { strict: true }],
  ["Nginx", "devops", "", "Linux, Networking", { strict: true }],
  ["Prometheus", "devops", "", "Grafana, Monitoring", { strict: true }],
  ["Grafana", "devops", "", "Prometheus, Monitoring", { strict: true }],
  ["Serverless", "devops", "serverless architecture", "AWS Lambda, Cloud Computing"],
  ["Monitoring", "devops", "observability, application monitoring", "Prometheus, Grafana"],
  ["Networking", "devops", "tcp/ip, computer networks, network protocols", "Linux, Cybersecurity"],

  // ---- Developer tools -------------------------------------------------------
  ["Git", "tool", "version control, git version control", "GitHub, GitLab, Bitbucket", { strict: true }],
  ["GitHub", "tool", "", "Git, GitLab, GitHub Actions", { strict: true }],
  ["GitLab", "tool", "", "Git, GitHub, GitLab CI", { strict: true }],
  ["Bitbucket", "tool", "", "Git, GitHub", { strict: true }],
  ["VS Code", "tool", "visual studio code, vscode", "IntelliJ"],
  ["IntelliJ", "tool", "intellij idea", "VS Code, Java", { strict: true }],
  ["Jupyter", "tool", "jupyter notebook, jupyter notebooks", "Python, Pandas, Data Analysis", { strict: true }],
  ["Postman", "tool", "", "REST API, Swagger", { strict: true }],
  ["Swagger", "tool", "openapi, api documentation", "REST API, Postman"],
  ["Jira", "tool", "atlassian jira", "Confluence, Agile, Scrum", { strict: true }],
  ["Confluence", "tool", "atlassian confluence", "Jira, Documentation", { strict: true }],
  ["Trello", "tool", "", "Jira, Asana", { strict: true }],
  ["Asana", "tool", "", "Jira, Trello", { strict: true }],
  ["Notion", "tool", "", "Confluence, Documentation", { strict: true }],
  ["Slack", "tool", "", "Microsoft Teams, Communication", { strict: true }],
  ["Microsoft Teams", "tool", "ms teams, teams", "Slack, Communication", { strict: true }],
  ["Microsoft Office", "tool", "ms office, microsoft office suite, office 365", "Excel, PowerPoint, Word"],
  ["PowerPoint", "tool", "microsoft powerpoint, ms powerpoint, ppt", "Presentation, Microsoft Office", { strict: true }],
  ["Word", "tool", "microsoft word, ms word", "Microsoft Office", { strict: true }],
  ["Outlook", "tool", "microsoft outlook", "Microsoft Office", { strict: true }],
  ["Salesforce", "tool", "salesforce crm", "HubSpot, CRM", { strict: true }],
  ["HubSpot", "tool", "hubspot crm", "Salesforce, CRM, Digital Marketing", { strict: true }],
  ["SAP", "tool", "sap erp", "ERP, Supply Chain", { strict: true }],
  ["QuickBooks", "tool", "", "Accounting, Finance"],
  ["Adobe Photoshop", "tool", "photoshop", "Adobe Illustrator, Graphic Design", { strict: true }],
  ["Adobe Illustrator", "tool", "illustrator", "Adobe Photoshop, Graphic Design", { strict: true }],
  ["Adobe XD", "tool", "xd", "Figma, UI Design", { strict: true }],
  ["Figma", "tool", "", "Adobe XD, UI Design, Prototyping", { strict: true }],
  ["Canva", "tool", "", "Adobe Photoshop, Graphic Design", { strict: true }],
  ["AutoCAD", "tool", "auto cad", "CAD, SolidWorks", { strict: true }],
  ["SolidWorks", "tool", "solid works", "AutoCAD, CAD", { strict: true }],
  ["Selenium", "tool", "selenium webdriver", "Cypress, Playwright, Test Automation", { strict: true }],
  ["Cypress", "tool", "", "Selenium, Playwright, Test Automation", { strict: true }],
  ["Playwright", "tool", "", "Selenium, Cypress, Test Automation", { strict: true }],
  ["Jest", "tool", "", "Unit Testing, JavaScript", { strict: true }],
  ["Pytest", "tool", "py test", "Unit Testing, Python", { strict: true }],
  ["JUnit", "tool", "junit 5", "Unit Testing, Java", { strict: true }],

  // ---- Engineering fundamentals ---------------------------------------------
  ["Data Structures", "engineering", "dsa, data structures and algorithms", "Algorithms, Problem Solving"],
  ["Algorithms", "engineering", "algorithmic problem solving", "Data Structures, Problem Solving"],
  ["Object-Oriented Programming", "engineering", "oop, object oriented programming, oops", "Java, C++, Design Patterns"],
  ["Design Patterns", "engineering", "software design patterns", "Object-Oriented Programming, System Design"],
  ["System Design", "engineering", "software architecture, systems design", "Microservices, Distributed Systems"],
  ["Distributed Systems", "engineering", "", "System Design, Microservices"],
  ["Unit Testing", "engineering", "unit tests, unit test", "Testing, Jest, Pytest"],
  ["Integration Testing", "engineering", "integration tests", "Testing, API Testing"],
  ["Test Automation", "engineering", "automated testing, automation testing, qa automation", "Selenium, Cypress, Playwright"],
  ["Testing", "engineering", "software testing, qa, quality assurance", "Unit Testing, Test Automation"],
  ["Debugging", "engineering", "troubleshooting", "Problem Solving"],
  ["Code Review", "engineering", "peer review", "Git, Software Engineering"],
  ["Performance Optimization", "engineering", "performance tuning, optimization", "System Design"],
  ["Accessibility", "engineering", "a11y, wcag, web accessibility", "Responsive Design, UI Design"],
  ["Responsive Design", "engineering", "mobile-first design, responsive web design", "CSS, UI Design"],
  ["Web Development", "engineering", "web dev, frontend development, front-end development, backend development, back-end development, full stack, full-stack", "HTML, CSS, JavaScript, React, Node.js"],
  ["API Development", "engineering", "api design, api integration, apis", "REST API, GraphQL, Postman"],
  ["Web Scraping", "engineering", "web crawler, beautifulsoup, scrapy", "Python, Data Engineering"],
  ["Mobile Development", "mobile", "mobile app development, android development, ios development", "React Native, Flutter, Android, iOS"],
  ["Android", "mobile", "android studio", "Kotlin, Java, Mobile Development", { strict: true }],
  ["iOS", "mobile", "xcode", "Swift, Mobile Development", { strict: true }],
  ["Embedded Systems", "engineering", "embedded c, firmware", "C, C++, IoT, Arduino"],
  ["Arduino", "engineering", "", "Embedded Systems, IoT, Raspberry Pi", { strict: true }],
  ["Raspberry Pi", "engineering", "raspberry pi", "Arduino, IoT, Embedded Systems"],
  ["IoT", "engineering", "internet of things", "Embedded Systems, Arduino"],
  ["Robotics", "engineering", "ros, robot operating system", "Embedded Systems, Control Systems"],
  ["Signal Processing", "engineering", "dsp, digital signal processing", "MATLAB, Control Systems"],
  ["Control Systems", "engineering", "", "MATLAB, Signal Processing"],
  ["CAD", "engineering", "computer aided design, computer-aided design", "AutoCAD, SolidWorks"],
  ["PCB Design", "engineering", "pcb layout, altium, kicad", "Embedded Systems, Electronics"],
  ["VLSI", "engineering", "verilog, vhdl, vlsi design", "Embedded Systems, Semiconductor"],
  ["Simulink", "engineering", "", "MATLAB, Control Systems", { strict: true }],
  ["Finite Element Analysis", "engineering", "fea, ansys", "CAD, SolidWorks"],
  ["Thermodynamics", "engineering", "", "Mechanical Engineering"],
  ["Blockchain", "domain", "web3, smart contracts, solidity", "Cryptography"],

  // ---- Security --------------------------------------------------------------
  ["Cybersecurity", "security", "cyber security, information security, infosec", "Network Security, Penetration Testing"],
  ["Network Security", "security", "", "Cybersecurity, Networking"],
  ["Penetration Testing", "security", "pentesting, pen testing, ethical hacking", "Cybersecurity, OWASP"],
  ["OWASP", "security", "owasp top 10", "Penetration Testing, Application Security"],
  ["Application Security", "security", "appsec", "OWASP, Cybersecurity"],
  ["Authentication", "security", "authn, sso, single sign-on", "Authorization, OAuth"],
  ["Authorization", "security", "authz, rbac, role-based access control", "Authentication, OAuth"],
  ["OAuth", "security", "oauth 2.0, oauth2, openid connect, oidc", "Authentication, Authorization"],
  ["Cryptography", "security", "encryption, hashing", "Cybersecurity, Blockchain"],
  ["GDPR", "security", "data privacy, data protection", "Compliance"],
  ["SOC 2", "security", "soc2", "Compliance, ISO 27001"],
  ["ISO 27001", "security", "iso27001", "Compliance, SOC 2"],
  ["Compliance", "security", "regulatory compliance", "GDPR, SOC 2"],

  // ---- Design & product ------------------------------------------------------
  ["UI Design", "design", "user interface design, ui/ux, ui ux", "UX Design, Figma, Visual Design"],
  ["UX Design", "design", "user experience design, user experience", "UI Design, User Research, Usability Testing"],
  ["User Research", "design", "ux research, user interviews", "UX Design, Usability Testing"],
  ["Wireframing", "design", "wireframes", "Prototyping, UI Design"],
  ["Prototyping", "design", "prototypes", "Wireframing, Figma"],
  ["Design Systems", "design", "design system", "UI Design, Figma"],
  ["Usability Testing", "design", "usability", "User Research, UX Design"],
  ["Interaction Design", "design", "ixd", "UI Design, UX Design"],
  ["Visual Design", "design", "graphic design", "UI Design, Adobe Photoshop"],
  ["Motion Design", "design", "motion graphics, after effects", "Visual Design"],
  ["Product Management", "business", "product manager, product ownership, product owner", "Business Analysis, Agile, Project Management"],
  ["Project Management", "business", "project manager, program management", "Agile, Scrum, Jira, Product Management"],
  ["Business Analysis", "business", "business analyst, business requirements", "Requirements Gathering, Product Management, Data Analysis"],
  ["Requirements Gathering", "business", "requirement gathering, business requirements gathering", "Business Analysis, Stakeholder Management"],
  ["Stakeholder Management", "business", "stakeholder communication, managing stakeholders", "Project Management, Communication"],
  ["Agile", "business", "agile methodologies, agile methodology, agile development", "Scrum, Kanban, Project Management", { strict: true }],
  ["Scrum", "business", "scrum master", "Agile, Kanban", { strict: true }],
  ["Kanban", "business", "", "Agile, Scrum", { strict: true }],
  ["Lean", "business", "lean six sigma, lean methodology", "Six Sigma, Operations", { strict: true }],
  ["Six Sigma", "business", "6 sigma", "Lean, Quality Assurance"],
  ["Quality Assurance", "business", "quality control, qa processes", "Testing, Six Sigma"],
  ["Market Research", "business", "market analysis, competitive analysis", "Business Analysis, Marketing"],
  ["Marketing", "business", "marketing strategy", "Digital Marketing, Content Marketing"],
  ["Digital Marketing", "business", "online marketing, performance marketing", "SEO, SEM, Google Analytics, Social Media"],
  ["SEO", "business", "search engine optimization", "SEM, Digital Marketing"],
  ["SEM", "business", "search engine marketing, google ads, ppc", "SEO, Digital Marketing"],
  ["Content Marketing", "business", "content strategy, content creation", "Copywriting, Digital Marketing"],
  ["Email Marketing", "business", "email campaigns, newsletter", "Digital Marketing, CRM"],
  ["Social Media", "business", "social media marketing, social media management", "Digital Marketing, Content Marketing"],
  ["Copywriting", "business", "copy writing", "Content Marketing, Branding"],
  ["Branding", "business", "brand strategy, brand management", "Marketing, Visual Design"],
  ["Go-to-Market", "business", "gtm, go to market", "Marketing, Sales"],
  ["Sales", "business", "sales strategy, b2b sales, b2c sales", "CRM, Lead Generation, Negotiation"],
  ["Lead Generation", "business", "lead gen", "Sales, Digital Marketing"],
  ["CRM", "business", "customer relationship management", "Salesforce, HubSpot, Sales"],
  ["Customer Support", "business", "customer service, customer success, client support", "Communication, CRM"],
  ["Account Management", "business", "client management, key account management", "Sales, Customer Support"],
  ["Operations", "business", "operations management, business operations", "Supply Chain, Process Improvement"],
  ["Process Improvement", "business", "business process improvement, process optimization", "Operations, Lean"],
  ["Supply Chain", "business", "supply chain management, logistics", "Operations, Procurement"],
  ["Procurement", "business", "sourcing, purchasing", "Supply Chain, Vendor Management"],
  ["Vendor Management", "business", "supplier management", "Procurement, Operations"],
  ["Financial Modeling", "business", "financial models", "Finance, Excel, Forecasting"],
  ["Forecasting", "business", "demand forecasting, financial forecasting", "Financial Modeling, Time Series"],
  ["Budgeting", "business", "budget management, cost control", "Finance, Financial Modeling"],
  ["Finance", "business", "financial analysis, corporate finance", "Financial Modeling, Accounting"],
  ["Accounting", "business", "bookkeeping, financial accounting", "Finance, QuickBooks"],
  ["KPI", "business", "kpis, key performance indicators, metrics", "Data Analysis, OKRs"],
  ["OKRs", "business", "objectives and key results, okr", "KPI, Product Management"],
  ["Human Resources", "business", "hr, recruitment, talent acquisition, hiring", "Interviewing, Onboarding"],
  ["Recruitment", "business", "recruiting, talent acquisition, hiring", "Human Resources, Interviewing"],
  ["Training", "business", "training and development, coaching", "Mentoring, Human Resources"],

  // ---- Soft skills -----------------------------------------------------------
  ["Communication", "soft", "communication skills, written communication, verbal communication, written and verbal communication", "Presentation, Active Listening, Stakeholder Management"],
  ["Teamwork", "soft", "team player, team work, working in a team, collaboration skills", "Collaboration, Cross-functional Collaboration"],
  ["Collaboration", "soft", "collaborate, collaborative, collaborating", "Teamwork, Cross-functional Collaboration"],
  ["Cross-functional Collaboration", "soft", "cross functional, cross-functional teams, cross functional teams", "Collaboration, Stakeholder Management"],
  ["Leadership", "soft", "leadership skills, team leadership, leading teams", "Mentoring, Team Management"],
  ["Team Management", "soft", "people management, managing teams, team lead", "Leadership, Mentoring"],
  ["Mentoring", "soft", "mentorship, coaching, mentoring junior", "Leadership, Training"],
  ["Problem Solving", "soft", "problem-solving, analytical problem solving, solving problems", "Critical Thinking, Analytical Thinking, Debugging"],
  ["Critical Thinking", "soft", "critical thinker", "Problem Solving, Analytical Thinking"],
  ["Analytical Thinking", "soft", "analytical skills, analytical mindset, analytical ability", "Data Analysis, Problem Solving, Critical Thinking"],
  ["Time Management", "soft", "prioritization, prioritization skills, deadline management", "Multitasking, Organization"],
  ["Organization", "soft", "organizational skills, organisation, multitasking", "Time Management"],
  ["Multitasking", "soft", "multi-tasking, handling multiple priorities", "Time Management, Organization"],
  ["Adaptability", "soft", "adaptable, flexibility, flexible", "Fast Learner"],
  ["Fast Learner", "soft", "quick learner, quick study, eagerness to learn, willingness to learn, self-starter", "Adaptability"],
  ["Attention to Detail", "soft", "detail-oriented, detail oriented, detail-oriented", "Quality Assurance"],
  ["Presentation", "soft", "presentation skills, presenting, presentations", "Communication, Public Speaking"],
  ["Public Speaking", "soft", "speaker, speaking engagements", "Presentation, Communication"],
  ["Negotiation", "soft", "negotiating, negotiation skills", "Sales, Conflict Resolution"],
  ["Conflict Resolution", "soft", "conflict management", "Negotiation, Communication"],
  ["Decision Making", "soft", "decision-making, sound judgment", "Problem Solving, Leadership"],
  ["Creativity", "soft", "creative thinking, creative problem solving", "Problem Solving"],
  ["Emotional Intelligence", "soft", "eq, empathy", "Communication, Leadership"],
  ["Active Listening", "soft", "listening skills", "Communication"],
  ["Self-Motivation", "soft", "self-motivated, motivation, proactive, self-driven", "Fast Learner"],
  ["Work Ethic", "soft", "hardworking, dependable, reliability, reliable", "Self-Motivation"],
  ["Customer Focus", "soft", "customer-centric, customer oriented, user focus", "Customer Support"],
  ["Results-Oriented", "soft", "results driven, results-driven, goal-oriented, achievement-oriented", "KPI"],
  ["Interpersonal Skills", "soft", "interpersonal, people skills, rapport", "Communication, Teamwork"],

  // ---- Domain knowledge ------------------------------------------------------
  ["Software Engineering", "domain", "software development, software developer, sde, swe", "Web Development, System Design"],
  ["Data Science", "domain", "data scientist", "Machine Learning, Statistics, Data Analysis"],
  ["Business Intelligence", "domain", "bi, business intelligence tools", "Power BI, Tableau, Data Analysis"],
  ["Product Analytics", "domain", "product analysis", "A/B Testing, Data Analysis, SQL"],
  ["E-commerce", "domain", "ecommerce, online retail", "Digital Marketing, Supply Chain"],
  ["Fintech", "domain", "financial technology, payments", "Finance, API Development"],
  ["Healthcare", "domain", "health care, medical", "Clinical Research"],
  ["Clinical Research", "domain", "clinical trials", "Healthcare"],
  ["Education", "domain", "teaching, edtech, tutoring, instruction", "Training, Communication"],
  ["Legal", "domain", "legal research, contracts", "Compliance"],
  ["Real Estate", "domain", "property management", "Sales"],
  ["Manufacturing", "domain", "production engineering, industrial engineering", "Operations, Supply Chain"],
  ["Mechanical Engineering", "domain", "mechanical design", "CAD, Thermodynamics"],
  ["Electrical Engineering", "domain", "electronics, electrical design", "Embedded Systems, PCB Design"],
  ["Civil Engineering", "domain", "structural engineering, construction", "CAD"],
  ["Chemical Engineering", "domain", "process engineering", "Manufacturing"],
  ["Biotechnology", "domain", "biotech, molecular biology", "Clinical Research"],
  ["Semiconductor", "domain", "semiconductors, chip design", "VLSI"],
  ["Telecommunications", "domain", "telecom, wireless", "Networking"],
  ["Media", "domain", "journalism, broadcasting, video production", "Content Marketing"],
  ["Nonprofit", "domain", "non-profit, ngo, social impact", "Community Outreach"],
  ["Community Outreach", "domain", "community engagement, volunteering", "Communication"],
];

export const SKILLS: SkillDef[] = RAW.map(([name, category, aliases, related, flags]) => ({
  name,
  category,
  aliases: aliases ? aliases.split(",").map((a) => a.trim()).filter(Boolean) : [],
  related: related ? related.split(",").map((r) => r.trim()).filter(Boolean) : [],
  strict: flags?.strict,
  needsContext: flags?.needsContext,
}));

const BY_NAME = new Map<string, SkillDef>(SKILLS.map((skill) => [skill.name.toLowerCase(), skill]));

/** Terms that must never be treated as skills even if they look technical. */
export const SKILL_STOP_TERMS = new Set([
  "go",
  "r",
  "c",
  "it",
  "ai",
  "ml",
  "qa",
  "hr",
  "bi",
  "ui",
  "ux",
  "cv",
  "pr",
  "sql", // kept as a skill; listed only to document intent (not used as stop)
]);

export function getSkill(name: string): SkillDef | undefined {
  return BY_NAME.get(name.trim().toLowerCase());
}

export function isKnownSkill(name: string): boolean {
  return BY_NAME.has(name.trim().toLowerCase());
}

export function skillsByCategory(category: SkillCategory): SkillDef[] {
  return SKILLS.filter((skill) => skill.category === category);
}

/** Canonical names of all skills (useful for UI suggestions and tests). */
export const SKILL_NAMES = SKILLS.map((skill) => skill.name);
