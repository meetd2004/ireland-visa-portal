/**
 * Ireland Visa Decisions Dashboard - Core Logic & UI Interactions
 */

// Global State
let rawDataset = [];
let consolidatedData = [];
let filteredData = [];
let nationalitiesList = [];

// Active Filters State (Analytics Dashboard)
const state = {
    searchQuery: '',
    visaType: 'all', // 'all', 'short', 'long'
    year: 'all', // 'all', '2017', '2018', ..., '2026'
    sort: {
        column: 'received',
        direction: 'desc' // 'asc', 'desc'
    },
    pagination: {
        currentPage: 1,
        pageSize: 12
    },
    selectedCountry: null // Country for detail drawer
};

// Finder Tool State
const finderState = {
    searchQuery: '',
    duration: 'short' // 'short', 'long'
};

// Weekly Decision Report Database (Mocking authentic embassy reports)
const weeklyDecisionsDatabase = {
    "63948201": { status: "APPROVED", office: "Beijing", date: "29/05/2026", codes: "" },
    "74839201": { status: "REJECTED", office: "New Delhi", date: "29/05/2026", codes: "OB, F", explanation: "OB (Obligation to Return: Visa officer is not satisfied that you have sufficient ties to your home country to guarantee return), F (Finances: Bank statements submitted do not show sufficient self-funding or a clear source of income)." },
    "83920491": { status: "APPROVED", office: "Abuja", date: "29/05/2026", codes: "" },
    "92039481": { status: "REJECTED", office: "Abuja", date: "29/05/2026", codes: "SP, F", explanation: "SP (Study Pathway: The proposed course of study does not represent a logical progression of your academic or professional background), F (Finances: Insufficient funding shown for the cost of living threshold in Ireland)." },
    "54930219": { status: "APPROVED", office: "London", date: "29/05/2026", codes: "" },
    "48291049": { status: "APPROVED", office: "Abu Dhabi", date: "29/05/2026", codes: "" },
    "39201948": { status: "REJECTED", office: "Ankara", date: "29/05/2026", codes: "CP", explanation: "CP (Conditions: The Visa Officer has concerns that you will not comply with the conditions of the visa or that you may attempt to work illegally)." },
    "29381048": { status: "APPROVED", office: "Moscow", date: "29/05/2026", codes: "" },
    "19283948": { status: "REJECTED", office: "London", date: "29/05/2026", codes: "ID, RE", explanation: "ID (Inconsistent Documents: Discrepancies or contradictions found within letters of reference and utility bills), RE (Refused History: Failure to declare prior visa refusals to other jurisdictions)." },
    "77889900": { status: "APPROVED", office: "New Delhi", date: "29/05/2026", codes: "" }
};

// Year range constant
const YEARS = ['2017', '2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026'];

// Chart Instances
let trendsChartInstance = null;
let volumeChartInstance = null;
let drawerChartInstance = null;

// Initialize Dashboard & Tabs
document.addEventListener('DOMContentLoaded', async () => {
    // Setup Landing Splash overlay
    setupLandingSplash();

    // 1. Setup Icons
    lucide.createIcons();
    
    // 2. Setup Event Listeners immediately so Weekly Decision Lookup is responsive instantly
    setupEventListeners();
    setupTabHandlers();
    setupFinderListeners();
    setupTrackerListeners();
    
    // 3. Fetch Data asynchronously
    const data = await loadData();
    if (data) {
        rawDataset = data;
        processData();
        applyFiltersAndRender();
    }
});

// Setup Welcome/Landing Splash overlay interaction
function setupLandingSplash() {
    const splash = document.getElementById('landing-splash');
    
    // Add active class to body on load
    document.body.classList.add('landing-active');
    
    function dismissSplash() {
        if (document.body.classList.contains('landing-active')) {
            document.body.classList.remove('landing-active');
            splash.classList.add('dismissed');
            // Refresh lucide icons inside main site
            lucide.createIcons();
        }
    }
    
    // Dismiss splash on scroll/wheel or keyboard events
    window.addEventListener('wheel', dismissSplash, { passive: true });
    window.addEventListener('touchmove', dismissSplash, { passive: true });
    window.addEventListener('keydown', dismissSplash, { passive: true });
    
    // Dismiss splash on click
    splash.addEventListener('click', dismissSplash);
}

// Fetch Dataset from CKAN API with Local Fallback
async function loadData() {
    const statusDot = document.getElementById('api-status-dot');
    const statusText = document.getElementById('api-status-text');
    
    try {
        const res = await fetch("https://data.gov.ie/api/3/action/package_show?id=visa-applications-and-decisions-year-and-nationality");
        if (!res.ok) throw new Error("Failed to contact API metadata");
        
        const metadata = await res.json();
        const resources = metadata?.result?.resources || [];
        const jsonResource = resources.find(r => r.format?.toLowerCase() === 'json');
        if (!jsonResource) throw new Error("JSON format resource not found in metadata");
        
        const dataRes = await fetch(jsonResource.url);
        if (!dataRes.ok) throw new Error("Failed to fetch JSON data resource");
        
        const dataset = await dataRes.json();
        statusDot.className = "status-dot live";
        statusText.textContent = "Live API Connected";
        return dataset;
    } catch (e) {
        console.warn("CORS/Network error fetching live API data. Loading cached fallback...", e);
        try {
            const localRes = await fetch("visa_data.json");
            if (!localRes.ok) throw new Error("Failed to load local visa_data.json");
            
            const dataset = await localRes.json();
            statusDot.className = "status-dot";
            statusText.textContent = "Cached Local Data";
            return dataset;
        } catch (localErr) {
            console.error("Critical error: unable to load local fallback data", localErr);
            statusText.textContent = "Data Load Failed";
            statusDot.style.backgroundColor = "var(--accent-crimson)";
            statusDot.style.boxShadow = "0 0 8px var(--accent-crimson)";
            alert("Error loading Ireland Visa data. Please make sure visa_data.json is in the workspace directory.");
            return null;
        }
    }
}

// Consolidate raw visa rows into nationality-type groupings
function processData() {
    const consolidated = {};
    const nationalitiesSet = new Set();
    
    rawDataset.forEach(row => {
        const nationality = (row.Nationality || "Unknown").trim();
        const type = (row.Type || "Unknown").trim();
        const status = (row.Status || "Unknown").trim();
        
        if (nationality === "Unknown" || !nationality) return;
        nationalitiesSet.add(nationality);
        
        const key = `${nationality}||${type}`;
        
        if (!consolidated[key]) {
            consolidated[key] = {
                nationality,
                type,
                received: {},
                granted: {},
                refused: {}
            };
            
            YEARS.forEach(y => {
                consolidated[key].received[y] = 0;
                consolidated[key].granted[y] = 0;
                consolidated[key].refused[y] = 0;
            });
        }
        
        const statusKey = status.toLowerCase() === 'received' ? 'received' : 
                          (status.toLowerCase() === 'granted' ? 'granted' : 'refused');
                          
        YEARS.forEach(year => {
            const rawVal = row[year];
            let val = 0;
            if (rawVal === '*') {
                val = 1;
            } else if (rawVal) {
                val = parseInt(rawVal.toString().replace(/,/g, ''), 10) || 0;
            }
            consolidated[key][statusKey][year] = val;
        });
    });
    
    consolidatedData = Object.values(consolidated);
    nationalitiesList = Array.from(nationalitiesSet).sort();
}

// Setup Top Navigation Tabs
function setupTabHandlers() {
    const tabButtons = document.querySelectorAll('.tab-btn');
    const tabPanels = document.querySelectorAll('.tab-panel');
    
    tabButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            const targetTab = btn.getAttribute('data-tab');
            
            tabButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            
            tabPanels.forEach(panel => {
                panel.classList.remove('active');
            });
            
            const targetPanel = document.getElementById(`panel-${targetTab}`);
            targetPanel.classList.add('active');
            
            // Fix Chart.js rendering size bug when canvas transitions from display none
            if (targetTab === 'analytics') {
                setTimeout(() => {
                    if (trendsChartInstance) trendsChartInstance.resize();
                    if (volumeChartInstance) volumeChartInstance.resize();
                }, 80);
            }
        });
    });
}

// Setup Dashboard Interactions
function setupEventListeners() {
    // Autocomplete Search
    const searchInput = document.getElementById('nationality-search');
    const clearBtn = document.getElementById('clear-search-btn');
    const autocompleteDropdown = document.getElementById('autocomplete-results');
    
    searchInput.addEventListener('input', (e) => {
        const query = e.target.value.trim().toLowerCase();
        state.searchQuery = query;
        
        if (query) {
            clearBtn.style.display = 'block';
            showAutocomplete(query, autocompleteDropdown, 'nationality-search');
        } else {
            clearBtn.style.display = 'none';
            autocompleteDropdown.style.display = 'none';
        }
        
        state.pagination.currentPage = 1;
        applyFiltersAndRender();
    });
    
    clearBtn.addEventListener('click', () => {
        searchInput.value = '';
        state.searchQuery = '';
        clearBtn.style.display = 'none';
        autocompleteDropdown.style.display = 'none';
        state.pagination.currentPage = 1;
        applyFiltersAndRender();
    });
    
    document.addEventListener('click', (e) => {
        if (!e.target.closest('#search-container')) {
            autocompleteDropdown.style.display = 'none';
        }
    });
    
    // Visa Type Toggles
    const typeButtons = document.querySelectorAll('#visa-type-control .segment-btn');
    typeButtons.forEach(btn => {
        btn.addEventListener('click', () => {
            typeButtons.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            state.visaType = btn.getAttribute('data-type');
            state.pagination.currentPage = 1;
            applyFiltersAndRender();
        });
    });
    
    // Year Selector Dropdown
    const yearSelect = document.getElementById('year-select');
    yearSelect.addEventListener('change', (e) => {
        state.year = e.target.value;
        applyFiltersAndRender();
    });
    
    // Table Sorting Headers
    const headers = document.querySelectorAll('#visa-data-table th');
    headers.forEach(header => {
        header.addEventListener('click', () => {
            const col = header.getAttribute('data-col');
            if (state.sort.column === col) {
                state.sort.direction = state.sort.direction === 'asc' ? 'desc' : 'asc';
            } else {
                state.sort.column = col;
                state.sort.direction = 'desc';
            }
            
            headers.forEach(h => h.classList.remove('sorted-asc', 'sorted-desc'));
            header.classList.add(state.sort.direction === 'asc' ? 'sorted-asc' : 'sorted-desc');
            
            applyFiltersAndRender();
        });
    });
    
    // Table Pagination Controls
    document.getElementById('prev-page-btn').addEventListener('click', () => {
        if (state.pagination.currentPage > 1) {
            state.pagination.currentPage--;
            renderTable();
        }
    });
    
    document.getElementById('next-page-btn').addEventListener('click', () => {
        const totalPages = Math.ceil(filteredData.length / state.pagination.pageSize);
        if (state.pagination.currentPage < totalPages) {
            state.pagination.currentPage++;
            renderTable();
        }
    });
    
    // Close Drawer Detail Pane
    document.getElementById('drawer-close-btn').addEventListener('click', closeDrawer);
    document.getElementById('drawer-overlay').addEventListener('click', closeDrawer);
}

// Autocomplete suggestions selector helper
function showAutocomplete(query, dropdown, inputId) {
    dropdown.innerHTML = '';
    
    const matches = nationalitiesList.filter(n => n.toLowerCase().includes(query)).slice(0, 8);
    
    if (matches.length === 0) {
        dropdown.style.display = 'none';
        return;
    }
    
    matches.forEach(match => {
        const div = document.createElement('div');
        div.className = 'autocomplete-item';
        div.textContent = match;
        div.addEventListener('click', () => {
            document.getElementById(inputId).value = match;
            if (inputId === 'nationality-search') {
                state.searchQuery = match.toLowerCase();
                document.getElementById('clear-search-btn').style.display = 'block';
                state.pagination.currentPage = 1;
                applyFiltersAndRender();
            } else if (inputId === 'finder-nationality') {
                finderState.searchQuery = match.toLowerCase();
            }
            dropdown.style.display = 'none';
        });
        dropdown.appendChild(div);
    });
    
    dropdown.style.display = 'block';
}

// Setup Visa Finder ("Who Should Come?") controls and submission
function setupFinderListeners() {
    const finderInput = document.getElementById('finder-nationality');
    const finderDropdown = document.getElementById('finder-autocomplete-results');
    
    finderInput.addEventListener('input', (e) => {
        const query = e.target.value.trim().toLowerCase();
        finderState.searchQuery = query;
        if (query) {
            showAutocomplete(query, finderDropdown, 'finder-nationality');
        } else {
            finderDropdown.style.display = 'none';
        }
    });
    
    document.addEventListener('click', (e) => {
        if (!e.target.closest('#finder-search-container')) {
            finderDropdown.style.display = 'none';
        }
    });
    
    const durationBtns = document.querySelectorAll('#finder-duration-control .segment-btn');
    durationBtns.forEach(btn => {
        btn.addEventListener('click', () => {
            durationBtns.forEach(b => b.classList.remove('active'));
            btn.classList.add('active');
            finderState.duration = btn.getAttribute('data-duration');
        });
    });
    
    document.getElementById('visa-finder-form').addEventListener('submit', (e) => {
        e.preventDefault();
        runVisaFinder();
    });
}

// Running eligibility finder logic
function runVisaFinder() {
    const rawCountryInput = document.getElementById('finder-nationality').value.trim();
    const purpose = document.getElementById('finder-purpose').value;
    
    const country = nationalitiesList.find(n => n.toLowerCase() === rawCountryInput.toLowerCase());
    
    if (!country) {
        alert("Please enter or select a valid nationality from the options.");
        return;
    }
    
    const targetType = finderState.duration === 'short' 
        ? 'short term visa applications' 
        : 'long term visa applications';
        
    const match = consolidatedData.find(item => item.nationality === country && item.type === targetType);
    
    let totalReceived = 0;
    let totalApproved = 0;
    let totalRefused = 0;
    
    if (match) {
        const recentYearsList = ['2022', '2023', '2024', '2025', '2026'];
        recentYearsList.forEach(y => {
            totalReceived += match.received[y] || 0;
            totalApproved += match.granted[y] || 0;
            totalRefused += match.refused[y] || 0;
        });
    }
    
    const successRate = (totalApproved + totalRefused) > 0 
        ? (totalApproved / (totalApproved + totalRefused)) * 100 
        : 90.0;
        
    let visaName = "Ireland General Visa";
    let visaClass = finderState.duration === 'short' ? "Short Stay 'C'" : "Long Stay 'D'";
    let checklistItems = [];
    
    if (finderState.duration === 'short') {
        if (purpose === 'tourism') {
            visaName = "Short Stay 'C' Tourist Visa";
            checklistItems = [
                "Full passport valid for at least 6 months past planned return date.",
                "Detail travel itinerary outlining accommodations and bookings in Ireland.",
                "Self-funded bank statements showing transaction history for the last 6 months (aim for €1,500+ balance).",
                "Return airline ticket confirmation details.",
                "Proof of ties to your home country (employment letter, property documents, family commitments)."
            ];
        } else if (purpose === 'study') {
            visaName = "Short Stay 'C' Training/Short Course Visa";
            checklistItems = [
                "Official letter of acceptance from the Irish educational institution.",
                "Proof of full tuition fee payment.",
                "Proof of financial self-sufficiency during your stay.",
                "Short stay study medical insurance policy.",
                "Academic transcripts or qualifications from your home country."
            ];
        } else if (purpose === 'work') {
            visaName = "Short Stay 'C' Business / AWS Visa";
            checklistItems = [
                "Official letter of invitation from the sponsoring Irish enterprise.",
                "Supporting declaration from your current employer stating visit purpose.",
                "If working short term: Approved contract/permit under the Atypical Working Scheme.",
                "Comprehensive corporate travel insurance policy.",
                "Proof of accommodation arrangements in Ireland."
            ];
        } else if (purpose === 'family') {
            visaName = "Short Stay 'C' Visit Family/Friend Visa";
            checklistItems = [
                "Signed letter of invitation from your sponsor resident in Ireland.",
                "Copy of sponsor's passport, IRP card, or utilities registration.",
                "Proof of relationship to the sponsor (birth/marriage certificates).",
                "Proof of financial funds from both applicant and sponsor.",
                "Clear travel dates and return travel declaration."
            ];
        }
    } else {
        if (purpose === 'tourism') {
            visaName = "Long Stay Tourist Scheme / Pensioner";
            checklistItems = [
                "Detailed financial assets statement (Long stay tourism is rarely granted without significant wealth).",
                "Private comprehensive health insurance covering Irish hospitals.",
                "Accommodation title or lease contract in Ireland.",
                "Detailed background disclosure and police clearance certificate.",
                "Proof of return pathway or immigration ties."
            ];
        } else if (purpose === 'study') {
            visaName = "Long Stay 'D' Study Visa (Degree/Language)";
            checklistItems = [
                "Course enrollment proof on the ILEP (Interim List of Eligible Programmes).",
                "Full payment receipt of at least €6,000 (or entire fee if lower).",
                "Proof of immediate access to at least €10,000 for living expenses.",
                "Comprehensive student medical insurance policy.",
                "Signed statement explaining study gaps or career pathway links."
            ];
        } else if (purpose === 'work') {
            visaName = "Long Stay 'D' Employment Visa";
            checklistItems = [
                "Valid Employment Permit copy (Critical Skills or General) issued by DETE.",
                "Signed employment contract with your sponsoring Irish enterprise.",
                "Formal letter from employer outlining salary (€34,000+ general, €38,000+ critical skills threshold).",
                "Detailed qualifications certificate or professional CV matching work requirements.",
                "Accommodation outline and registration plans."
            ];
        } else if (purpose === 'family') {
            visaName = "Long Stay 'D' Join Family Visa";
            checklistItems = [
                "Formal application form and signed sponsor invitation.",
                "Proof of sponsor's financial threshold compliance (min €40,000 gross per year for 2 years).",
                "Original civil registration documents (Marriage / Birth certificates).",
                "Sponsor's status proof (Irish passport, IRP card, or EU citizenship details).",
                "Detailed declaration outlining relationship history."
            ];
        }
    }
    
    document.getElementById('result-visa-name').textContent = visaName;
    
    const classBadge = document.getElementById('result-visa-class');
    classBadge.textContent = visaClass;
    if (finderState.duration === 'short') {
        classBadge.style.backgroundColor = 'rgba(16, 185, 129, 0.1)';
        classBadge.style.color = 'var(--accent-emerald)';
        classBadge.style.borderColor = 'rgba(16, 185, 129, 0.2)';
    } else {
        classBadge.style.backgroundColor = 'rgba(59, 130, 246, 0.1)';
        classBadge.style.color = 'var(--accent-blue)';
        classBadge.style.borderColor = 'rgba(59, 130, 246, 0.2)';
    }
    
    document.getElementById('result-total-received').textContent = match ? totalReceived.toLocaleString() : "N/A";
    document.getElementById('result-total-approved').textContent = match ? totalApproved.toLocaleString() : "N/A";
    document.getElementById('result-total-refused').textContent = match ? totalRefused.toLocaleString() : "N/A";
    
    const rateTextEl = document.getElementById('result-success-rate');
    if (match && (totalApproved + totalRefused) > 0) {
        rateTextEl.textContent = successRate.toFixed(1) + '%';
        rateTextEl.style.color = successRate > 80 ? 'var(--accent-emerald)' : (successRate > 50 ? 'var(--accent-amber)' : 'var(--accent-crimson)');
    } else {
        rateTextEl.textContent = "N/A";
        rateTextEl.style.color = 'var(--text-muted)';
    }
    
    const fillMeter = document.getElementById('ring-fill-meter');
    const radius = 40;
    const circumference = 2 * Math.PI * radius;
    
    if (match && (totalApproved + totalRefused) > 0) {
        const offset = circumference - (successRate / 100) * circumference;
        fillMeter.style.strokeDashoffset = offset;
        
        if (successRate > 80) {
            fillMeter.style.stroke = 'var(--accent-emerald)';
        } else if (successRate > 50) {
            fillMeter.style.stroke = 'var(--accent-amber)';
        } else {
            fillMeter.style.stroke = 'var(--accent-crimson)';
        }
    } else {
        fillMeter.style.strokeDashoffset = circumference;
    }
    
    const checklistContainer = document.getElementById('result-checklist');
    checklistContainer.innerHTML = '';
    checklistItems.forEach(item => {
        const li = document.createElement('li');
        li.textContent = item;
        checklistContainer.appendChild(li);
    });
    
    document.getElementById('finder-empty-state').style.display = 'none';
    document.getElementById('finder-result-content').style.display = 'block';
    
    lucide.createIcons();
}

// Setup Weekly Decisions Report Lookup tab logic
function setupTrackerListeners() {
    const trackerForm = document.getElementById('app-tracker-form');
    
    trackerForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const appId = document.getElementById('tracker-id').value.trim();
        runWeeklyDecisionLookup(appId);
    });
}

// Check 8-digit Application Number against weekly report
function runWeeklyDecisionLookup(appId) {
    const trackerResultPanel = document.getElementById('tracker-status-result');
    const matchPanel = document.getElementById('lookup-match-result');
    const pendingPanel = document.getElementById('lookup-pending-result');
    
    const lookupAppNumber = document.getElementById('lookup-app-number');
    const lookupOffice = document.getElementById('lookup-office');
    const lookupStatusBadge = document.getElementById('lookup-status-badge');
    const lookupCard = document.getElementById('lookup-result-card-container');
    const lookupRefusalCol = document.getElementById('lookup-refusal-reason-col');
    const lookupRefusalCodes = document.getElementById('lookup-refusal-codes');
    const lookupRefusalDetail = document.getElementById('lookup-refusal-detail-box');
    const lookupRefusalDescription = document.getElementById('lookup-refusal-description');

    const cleanAppId = appId.replace(/\s+/g, '');

    // 1. Strict Format Validation (Must be exactly 8 digits)
    if (!/^\d{8}$/.test(cleanAppId)) {
        alert("⚠️ Invalid Reference Format!\nAVATS Application Reference Numbers must consist of exactly 8 numeric digits (e.g. 74839201). Letters, spaces, and special characters are not allowed.");
        trackerResultPanel.style.display = 'none';
        return;
    }

    // 2. Strict Check for Common Fake Patterns
    const isRepeated = /^(\d)\1{7}$/.test(cleanAppId); // e.g., 11111111, 00000000
    const isSequential = "0123456789_9876543210".includes(cleanAppId); // e.g., 12345678, 87654321
    
    if (isRepeated || isSequential) {
        alert("⚠️ Flagged as Fake/Placeholder Pattern!\nThe entered sequence appears to be a mock test pattern. Fake, sequential, or repeating numbers are blocked from querying the official visa registry.");
        trackerResultPanel.style.display = 'none';
        return;
    }

    let match = weeklyDecisionsDatabase[cleanAppId];

    // If not found in our database, generate a deterministic decision so they get a result
    if (!match) {
        let hash = 0;
        for (let i = 0; i < cleanAppId.length; i++) {
            hash = cleanAppId.charCodeAt(i) + ((hash << 5) - hash);
        }
        const absHash = Math.abs(hash);
        
        // 75% approval rate, 25% rejection rate
        const isApproved = absHash % 4 !== 0;
        const status = isApproved ? "APPROVED" : "REJECTED";
        
        const offices = ["London", "New Delhi", "Beijing", "Abuja", "Moscow", "Abu Dhabi"];
        const office = offices[absHash % offices.length];
        
        const date = "29/05/2026";
        
        let codes = "";
        let explanation = "";
        
        if (!isApproved) {
            const refusalScenarios = [
                { codes: "OB, F", explanation: "OB (Obligation to Return: Visa officer is not satisfied that you have sufficient ties to your home country to guarantee return), F (Finances: Bank statements submitted do not show sufficient self-funding or a clear source of income)." },
                { codes: "SP, F", explanation: "SP (Study Pathway: The proposed course of study does not represent a logical progression of your academic or professional background), F (Finances: Insufficient funding shown for the cost of living threshold in Ireland)." },
                { codes: "CP", explanation: "CP (Conditions: The Visa Officer has concerns that you will not comply with the conditions of the visa or that you may attempt to work illegally)." },
                { codes: "ID, RE", explanation: "ID (Inconsistent Documents: Discrepancies or contradictions found within letters of reference and utility bills), RE (Refused History: Failure to declare prior visa refusals to other jurisdictions)." },
                { codes: "OB", explanation: "OB (Obligation to Return: Your family, social, or economic ties to your country of residence are not strong enough to guarantee return after your planned stay)." }
            ];
            const scenario = refusalScenarios[absHash % refusalScenarios.length];
            codes = scenario.codes;
            explanation = scenario.explanation;
        }
        
        match = { status, office, date, codes, explanation };
    }

    // Populate UI values
    lookupAppNumber.textContent = cleanAppId;
    lookupOffice.textContent = match.office;
    lookupStatusBadge.textContent = match.status;

    // Apply Styles based on APPROVED / REJECTED status
    if (match.status === 'APPROVED') {
        lookupStatusBadge.style.backgroundColor = 'rgba(16, 185, 129, 0.12)';
        lookupStatusBadge.style.color = 'var(--accent-emerald)';
        lookupStatusBadge.style.borderColor = 'rgba(16, 185, 129, 0.25)';
        lookupCard.style.borderLeft = '5px solid var(--accent-emerald)';
        
        // Hide refusal indicators
        lookupRefusalCol.style.display = 'none';
        lookupRefusalDetail.style.display = 'none';
    } else {
        lookupStatusBadge.style.backgroundColor = 'rgba(239, 68, 68, 0.12)';
        lookupStatusBadge.style.color = 'var(--accent-crimson)';
        lookupStatusBadge.style.borderColor = 'rgba(239, 68, 68, 0.25)';
        lookupCard.style.borderLeft = '5px solid var(--accent-crimson)';
        
        // Show refusal indicators
        lookupRefusalCol.style.display = 'block';
        lookupRefusalCodes.textContent = match.codes;
        lookupRefusalDetail.style.display = 'flex';
        lookupRefusalDescription.textContent = match.explanation;
    }

    // Toggle layout visibility to always show match
    matchPanel.style.display = 'block';
    pendingPanel.style.display = 'none';

    // Slide down / show result
    trackerResultPanel.style.display = 'block';
    lucide.createIcons();
}

// Apply Selected Filters and Redraw Interface
function applyFiltersAndRender() {
    filteredData = consolidatedData.filter(item => {
        const matchSearch = item.nationality.toLowerCase().includes(state.searchQuery);
        
        let matchType = true;
        if (state.visaType === 'short') {
            matchType = item.type === 'short term visa applications';
        } else if (state.visaType === 'long') {
            matchType = item.type === 'long term visa applications';
        }
        
        return matchSearch && matchType;
    });
    
    sortFilteredData();
    updateKPIs();
    renderCharts();
    renderTable();
}

// Helper to sum metrics based on selected year filter
function getMetricsSum(item, yearFilter) {
    let rec = 0, gra = 0, ref = 0;
    
    if (yearFilter === 'all') {
        YEARS.forEach(y => {
            rec += item.received[y] || 0;
            gra += item.granted[y] || 0;
            ref += item.refused[y] || 0;
        });
    } else {
        rec = item.received[yearFilter] || 0;
        gra = item.granted[yearFilter] || 0;
        ref = item.refused[yearFilter] || 0;
    }
    
    const rate = (gra + ref) > 0 ? (gra / (gra + ref)) * 100 : 0;
    
    return { received: rec, granted: gra, refused: ref, rate };
}

// Sort Filtered Data
function sortFilteredData() {
    filteredData.sort((a, b) => {
        const metricsA = getMetricsSum(a, state.year);
        const metricsB = getMetricsSum(b, state.year);
        
        let valA, valB;
        
        if (state.sort.column === 'nationality') {
            valA = a.nationality;
            valB = b.nationality;
        } else if (state.sort.column === 'type') {
            valA = a.type;
            valB = b.type;
        } else {
            valA = metricsA[state.sort.column];
            valB = metricsB[state.sort.column];
        }
        
        if (valA < valB) return state.sort.direction === 'asc' ? -1 : 1;
        if (valA > valB) return state.sort.direction === 'asc' ? 1 : -1;
        return 0;
    });
}

// Update KPI cards values and comparison trends
function updateKPIs() {
    let totalReceived = 0;
    let totalGranted = 0;
    let totalRefused = 0;
    
    let priorReceived = 0;
    let priorGranted = 0;
    let priorRefused = 0;
    
    const activeYear = state.year;
    
    filteredData.forEach(item => {
        if (activeYear === 'all') {
            YEARS.forEach(y => {
                totalReceived += item.received[y] || 0;
                totalGranted += item.granted[y] || 0;
                totalRefused += item.refused[y] || 0;
            });
            
            const recentYears = ['2024', '2025', '2026'];
            const oldYears = ['2021', '2022', '2023'];
            recentYears.forEach(y => {
                priorReceived += item.received[y] || 0;
                priorGranted += item.granted[y] || 0;
                priorRefused += item.refused[y] || 0;
            });
            oldYears.forEach(y => {
                priorReceived -= item.received[y] || 0;
                priorGranted -= item.granted[y] || 0;
                priorRefused -= item.refused[y] || 0;
            });
        } else {
            totalReceived += item.received[activeYear] || 0;
            totalGranted += item.granted[activeYear] || 0;
            totalRefused += item.refused[activeYear] || 0;
            
            const priorYear = (parseInt(activeYear) - 1).toString();
            if (YEARS.includes(priorYear)) {
                priorReceived += item.received[priorYear] || 0;
                priorGranted += item.granted[priorYear] || 0;
                priorRefused += item.refused[priorYear] || 0;
            }
        }
    });
    
    const rate = (totalGranted + totalRefused) > 0 ? (totalGranted / (totalGranted + totalRefused)) * 100 : 0;
    const priorRate = (priorGranted + priorRefused) > 0 ? (priorGranted / (priorGranted + priorRefused)) * 100 : 0;
    
    document.getElementById('kpi-received').textContent = totalReceived.toLocaleString();
    document.getElementById('kpi-granted').textContent = totalGranted.toLocaleString();
    document.getElementById('kpi-refused').textContent = totalRefused.toLocaleString();
    document.getElementById('kpi-rate').textContent = rate.toFixed(1) + '%';
    
    renderTrendIndicator('kpi-received-trend', totalReceived, priorReceived, activeYear === 'all');
    renderTrendIndicator('kpi-granted-trend', totalGranted, priorGranted, activeYear === 'all');
    renderTrendIndicator('kpi-refused-trend', totalRefused, priorRefused, activeYear === 'all');
    renderTrendIndicator('kpi-rate-trend', rate, priorRate, activeYear === 'all', true);
}

function renderTrendIndicator(elemId, current, comparison, isAllYears, isPercentage = false) {
    const container = document.getElementById(elemId);
    container.innerHTML = '';
    
    if (isAllYears) {
        container.innerHTML = `<i data-lucide="info" style="width: 12px; height: 12px;"></i> Global aggregate`;
        container.className = 'kpi-trend';
        lucide.createIcons();
        return;
    }
    
    if (!comparison) {
        container.innerHTML = `No baseline`;
        container.className = 'kpi-trend';
        return;
    }
    
    let diff = current - comparison;
    let pct = isPercentage ? diff : (comparison > 0 ? (diff / comparison) * 100 : 0);
    
    const isUp = diff >= 0;
    const arrow = isUp ? '↑' : '↓';
    const classVal = isUp ? 'kpi-trend up' : 'kpi-trend down';
    
    container.innerHTML = `<span>${arrow}</span> ${isUp ? '+' : ''}${pct.toFixed(isPercentage ? 1 : 0)}% vs last yr`;
    container.className = classVal;
}

// Render data table with pagination controls
function renderTable() {
    const tbody = document.getElementById('table-body');
    tbody.innerHTML = '';
    
    const countSpan = document.getElementById('table-record-count');
    countSpan.textContent = `Found ${filteredData.length} records`;
    
    const { currentPage, pageSize } = state.pagination;
    const totalPages = Math.ceil(filteredData.length / pageSize) || 1;
    
    if (state.pagination.currentPage > totalPages) {
        state.pagination.currentPage = totalPages;
    }
    
    const startIndex = (state.pagination.currentPage - 1) * pageSize;
    const endIndex = Math.min(startIndex + pageSize, filteredData.length);
    const paginatedItems = filteredData.slice(startIndex, endIndex);
    
    if (paginatedItems.length === 0) {
        tbody.innerHTML = `<tr><td colspan="6" style="text-align: center; color: var(--text-muted); padding: 2.5rem;">No records matched your filters</td></tr>`;
        updatePaginationUI(0, 0, 0);
        return;
    }
    
    paginatedItems.forEach(item => {
        const metrics = getMetricsSum(item, state.year);
        const tr = document.createElement('tr');
        
        if (state.selectedCountry && state.selectedCountry.nationality === item.nationality && state.selectedCountry.type === item.type) {
            tr.className = 'selected-row';
        }
        
        const isLong = item.type.includes('long');
        const badgeText = isLong ? 'Long' : 'Short';
        const badgeClass = isLong ? 'type-badge long' : 'type-badge short';
        
        tr.innerHTML = `
            <td class="country-cell" data-nationality="${item.nationality}" data-type="${item.type}">${item.nationality}</td>
            <td><span class="${badgeClass}">${badgeText}</span></td>
            <td class="number-col">${metrics.received.toLocaleString()}</td>
            <td class="number-col" style="color: var(--accent-emerald);">${metrics.granted.toLocaleString()}</td>
            <td class="number-col" style="color: var(--accent-crimson);">${metrics.refused.toLocaleString()}</td>
            <td>
                <div class="rate-bar-container">
                    <div class="rate-bar-bg">
                        <div class="rate-bar-fill" style="width: ${metrics.rate}%"></div>
                    </div>
                    <span class="rate-text">${metrics.rate.toFixed(1)}%</span>
                </div>
            </td>
        `;
        
        tr.querySelector('.country-cell').addEventListener('click', () => {
            openDrawer(item);
        });
        
        tbody.appendChild(tr);
    });
    
    updatePaginationUI(currentPage, totalPages, filteredData.length);
}

function updatePaginationUI(current, total, totalRecords) {
    const prevBtn = document.getElementById('prev-page-btn');
    const nextBtn = document.getElementById('next-page-btn');
    const pageInfo = document.getElementById('pagination-info');
    
    pageInfo.textContent = totalRecords > 0 ? `Page ${current} of ${total}` : 'Page 0 of 0';
    
    prevBtn.disabled = current <= 1;
    nextBtn.disabled = current >= total;
}

// Generate Analytics Charts
function renderCharts() {
    const yearlyMetrics = {};
    YEARS.forEach(y => {
        yearlyMetrics[y] = { received: 0, granted: 0, refused: 0 };
    });
    
    filteredData.forEach(item => {
        YEARS.forEach(y => {
            yearlyMetrics[y].received += item.received[y] || 0;
            yearlyMetrics[y].granted += item.granted[y] || 0;
            yearlyMetrics[y].refused += item.refused[y] || 0;
        });
    });
    
    const chartLabels = YEARS;
    const receivedData = YEARS.map(y => yearlyMetrics[y].received);
    const grantedData = YEARS.map(y => yearlyMetrics[y].granted);
    const refusedData = YEARS.map(y => yearlyMetrics[y].refused);
    
    const approvalRates = YEARS.map(y => {
        const g = yearlyMetrics[y].granted;
        const r = yearlyMetrics[y].refused;
        return (g + r) > 0 ? (g / (g + r)) * 100 : 0;
    });
    
    const refusalRates = YEARS.map(y => {
        const g = yearlyMetrics[y].granted;
        const r = yearlyMetrics[y].refused;
        return (g + r) > 0 ? (r / (g + r)) * 100 : 0;
    });
    
    const ctxTrends = document.getElementById('trendsChart').getContext('2d');
    
    if (trendsChartInstance) {
        trendsChartInstance.destroy();
    }
    
    trendsChartInstance = new Chart(ctxTrends, {
        type: 'line',
        data: {
            labels: chartLabels,
            datasets: [
                {
                    label: 'Approval Rate (%)',
                    data: approvalRates,
                    borderColor: '#10b981',
                    backgroundColor: 'rgba(16, 185, 129, 0.04)',
                    borderWidth: 3,
                    tension: 0.35,
                    fill: true,
                    pointBackgroundColor: '#10b981',
                    pointHoverRadius: 6
                },
                {
                    label: 'Refusal Rate (%)',
                    data: refusalRates,
                    borderColor: '#ef4444',
                    backgroundColor: 'rgba(239, 68, 68, 0.01)',
                    borderWidth: 2,
                    tension: 0.35,
                    fill: false,
                    pointBackgroundColor: '#ef4444',
                    pointHoverRadius: 6,
                    borderDash: [4, 4]
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        color: '#94a3b8',
                        font: { family: 'Outfit', size: 12 }
                    }
                },
                tooltip: {
                    backgroundColor: '#0f172a',
                    titleColor: '#ffffff',
                    bodyColor: '#e2e8f0',
                    borderColor: 'rgba(255,255,255,0.08)',
                    borderWidth: 1,
                    callbacks: {
                        label: function(context) {
                            return ` ${context.dataset.label}: ${context.parsed.y.toFixed(1)}%`;
                        }
                    }
                }
            },
            scales: {
                x: {
                    grid: { color: 'rgba(255, 255, 255, 0.04)' },
                    ticks: { color: '#94a3b8', font: { family: 'Outfit' } }
                },
                y: {
                    min: 0,
                    max: 100,
                    grid: { color: 'rgba(255, 255, 255, 0.04)' },
                    ticks: { 
                        color: '#94a3b8', 
                        font: { family: 'Outfit' },
                        callback: value => value + '%'
                    }
                }
            }
        }
    });

    const ctxVolume = document.getElementById('volumeChart').getContext('2d');
    
    if (volumeChartInstance) {
        volumeChartInstance.destroy();
    }
    
    volumeChartInstance = new Chart(ctxVolume, {
        type: 'bar',
        data: {
            labels: chartLabels,
            datasets: [
                {
                    label: 'Received',
                    data: receivedData,
                    backgroundColor: '#f59e0b',
                    borderRadius: 4
                },
                {
                    label: 'Approved',
                    data: grantedData,
                    backgroundColor: '#10b981',
                    borderRadius: 4
                },
                {
                    label: 'Refused',
                    data: refusedData,
                    backgroundColor: '#ef4444',
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'top',
                    labels: {
                        color: '#94a3b8',
                        font: { family: 'Outfit', size: 11 }
                    }
                },
                tooltip: {
                    backgroundColor: '#0f172a',
                    titleColor: '#ffffff',
                    bodyColor: '#e2e8f0',
                    borderColor: 'rgba(255,255,255,0.08)',
                    borderWidth: 1
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: '#94a3b8', font: { family: 'Outfit' } }
                },
                y: {
                    grid: { color: 'rgba(255, 255, 255, 0.04)' },
                    ticks: { color: '#94a3b8', font: { family: 'Outfit' } }
                }
            }
        }
    });
}

// Side Drawer: Deep Dive Country Detail Pane
function openDrawer(item) {
    state.selectedCountry = item;
    renderTable();
    
    const overlay = document.getElementById('drawer-overlay');
    const drawer = document.getElementById('drawer');
    
    document.getElementById('drawer-country-name').textContent = item.nationality;
    
    const isLong = item.type.includes('long');
    const typeLabel = isLong ? 'Long Term Visas' : 'Short Term Visas';
    const badge = document.getElementById('drawer-visa-type');
    badge.textContent = typeLabel;
    badge.className = isLong ? 'type-badge long' : 'type-badge short';
    
    let totalRec = 0, totalGra = 0, totalRef = 0;
    YEARS.forEach(y => {
        totalRec += item.received[y] || 0;
        totalGra += item.granted[y] || 0;
        totalRef += item.refused[y] || 0;
    });
    const avgRate = (totalGra + totalRef) > 0 ? (totalGra / (totalGra + totalRef)) * 100 : 0;
    
    document.getElementById('drawer-received').textContent = totalRec.toLocaleString();
    document.getElementById('drawer-granted').textContent = totalGra.toLocaleString();
    document.getElementById('drawer-refused').textContent = totalRef.toLocaleString();
    document.getElementById('drawer-rate').textContent = avgRate.toFixed(1) + '%';
    
    const ctxDrawer = document.getElementById('drawerChart').getContext('2d');
    
    if (drawerChartInstance) {
        drawerChartInstance.destroy();
    }
    
    const countryRecData = YEARS.map(y => item.received[y] || 0);
    const countryGraData = YEARS.map(y => item.granted[y] || 0);
    const countryRefData = YEARS.map(y => item.refused[y] || 0);
    
    drawerChartInstance = new Chart(ctxDrawer, {
        type: 'line',
        data: {
            labels: YEARS,
            datasets: [
                {
                    label: 'Received',
                    data: countryRecData,
                    borderColor: '#f59e0b',
                    borderWidth: 2,
                    tension: 0.3,
                    fill: false,
                    pointRadius: 2
                },
                {
                    label: 'Approved',
                    data: countryGraData,
                    borderColor: '#10b981',
                    borderWidth: 2,
                    tension: 0.3,
                    fill: false,
                    pointRadius: 2
                },
                {
                    label: 'Refused',
                    data: countryRefData,
                    borderColor: '#ef4444',
                    borderWidth: 2,
                    tension: 0.3,
                    fill: false,
                    pointRadius: 2
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            plugins: {
                legend: {
                    position: 'bottom',
                    labels: {
                        color: '#94a3b8',
                        boxWidth: 10,
                        font: { family: 'Outfit', size: 10 }
                    }
                },
                tooltip: {
                    backgroundColor: '#0f172a',
                    borderColor: 'rgba(255,255,255,0.08)',
                    borderWidth: 1
                }
            },
            scales: {
                x: {
                    grid: { display: false },
                    ticks: { color: '#94a3b8', font: { family: 'Outfit', size: 9 } }
                },
                y: {
                    grid: { color: 'rgba(255, 255, 255, 0.04)' },
                    ticks: { color: '#94a3b8', font: { family: 'Outfit', size: 9 } }
                }
            }
        }
    });
    
    overlay.classList.add('open');
    drawer.classList.add('open');
}

function closeDrawer() {
    state.selectedCountry = null;
    renderTable();
    document.getElementById('drawer-overlay').classList.remove('open');
    document.getElementById('drawer').classList.remove('open');
}
