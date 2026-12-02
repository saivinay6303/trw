
/* =====================================================
   INDIA CRIME TRENDS & HOTSPOT EXPLORER
   COMPLETE JAVASCRIPT FRONTEND

   Features:
   1. India district map using geoBoundaries
   2. State, district, category and year filters
   3. Crime records table
   4. Year-wise crime trend chart
   5. Crime category comparison chart
   6. Top 10 district hotspots
   7. Top 10 state comparison
   8. Random Forest prediction
   9. CSV import and reset
   10. Synthetic/imported data source identification
   ===================================================== */


/* =====================================================
   1. INITIALIZE MAP
   ===================================================== */

const map = L.map('map', {
    scrollWheelZoom: true
}).setView([22.8, 79.0], 4);

const osm = L.tileLayer(
    'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    {
        maxZoom: 18,
        attribution: '&copy; OpenStreetMap contributors'
    }
);

const carto = L.tileLayer(
    'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png',
    {
        maxZoom: 19,
        attribution: '&copy; OpenStreetMap &copy; CARTO'
    }
);

osm.addTo(map);

L.control.layers({
    'OpenStreetMap': osm,
    'Light map (CARTO)': carto
}, null, {
    collapsed: true
}).addTo(map);

let tileErrors = 0;

osm.on('tileerror', () => {
    tileErrors++;

    if (tileErrors >= 3 && !map.hasLayer(carto)) {
        map.addLayer(carto);
    }
});


/* =====================================================
   2. STATE REFERENCE COORDINATES
   ===================================================== */

const coords = {
    'Andhra Pradesh': [15.9, 79.7],
    'Arunachal Pradesh': [28.2, 94.7],
    'Assam': [26.2, 92.9],
    'Bihar': [25.9, 85.3],
    'Chhattisgarh': [21.3, 81.8],
    'Goa': [15.3, 74.1],
    'Gujarat': [22.3, 71.2],
    'Haryana': [29.1, 76.1],
    'Himachal Pradesh': [31.1, 77.2],
    'Jharkhand': [23.6, 85.3],
    'Karnataka': [15.3, 75.7],
    'Kerala': [10.5, 76.3],
    'Madhya Pradesh': [23.5, 78.5],
    'Maharashtra': [19.7, 75.7],
    'Manipur': [24.7, 93.9],
    'Meghalaya': [25.5, 91.3],
    'Mizoram': [23.2, 92.8],
    'Nagaland': [26.1, 94.5],
    'Odisha': [20.9, 84.8],
    'Punjab': [31.1, 75.3],
    'Rajasthan': [26.8, 73.8],
    'Sikkim': [27.5, 88.5],
    'Tamil Nadu': [11.1, 78.7],
    'Telangana': [18.1, 79.0],
    'Tripura': [23.8, 91.3],
    'Uttar Pradesh': [26.8, 80.9],
    'Uttarakhand': [30.1, 79.0],
    'West Bengal': [22.9, 87.8],
    'Andaman and Nicobar Islands': [11.7, 92.7],
    'Chandigarh': [30.7, 76.8],
    'Dadra and Nagar Haveli and Daman and Diu': [20.2, 73.0],
    'Delhi': [28.6, 77.2],
    'Jammu and Kashmir': [33.8, 76.6],
    'Ladakh': [34.2, 77.6],
    'Lakshadweep': [10.1, 72.6],
    'Puducherry': [11.9, 79.8]
};


/* =====================================================
   3. MAP MARKER LAYER
   ===================================================== */

const markerLayer = L.layerGroup().addTo(map);


/* =====================================================
   4. INDIA DISTRICT BOUNDARY DATA
   ===================================================== */

const GEOBOUNDARIES_API =
    'https://www.geoboundaries.org/api/current/gbOpen/IND/ADM2/';

const districtCoordinates = new Map();
const districtCoordinatesByName = new Map();

let districtCoordinatesPromise = null;


/* =====================================================
   5. LOCATION NAME NORMALIZATION
   ===================================================== */

function normalizeLocation(value) {

    return String(value || '')
        .trim()
        .toLowerCase()
        .replace(/&/g, 'and')
        .replace(/[^a-z0-9]/g, '');

}

function normalizeState(value) {

    const name = normalizeLocation(value);

    const aliases = {
        'nctofdelhi': 'delhi',
        'nationalcapitalterritoryofdelhi': 'delhi',
        'orissa': 'odisha',
        'uttaranchal': 'uttarakhand',
        'pondicherry': 'puducherry'
    };

    return aliases[name] || name;

}


/* =====================================================
   6. SAVE DISTRICT COORDINATES
   ===================================================== */

function saveDistrictCoordinate(
    stateName,
    districtName,
    position
) {

    if (!districtName || !position) {
        return;
    }

    const normalizedDistrict =
        normalizeLocation(districtName);

    if (!normalizedDistrict) {
        return;
    }

    const entry = {
        state: stateName || '',
        district: districtName,
        position: position
    };

    if (stateName) {

        const key =
            normalizeState(stateName) + '|' +
            normalizedDistrict;

        districtCoordinates.set(key, position);

    }

    if (!districtCoordinatesByName.has(normalizedDistrict)) {

        districtCoordinatesByName.set(
            normalizedDistrict,
            []
        );

    }

    districtCoordinatesByName
        .get(normalizedDistrict)
        .push(entry);

}


/* =====================================================
   7. FIND DISTRICT CENTER
   ===================================================== */

function getFeatureCenter(feature) {

    try {

        const boundaryLayer = L.geoJSON(feature);
        const bounds = boundaryLayer.getBounds();

        if (!bounds.isValid()) {
            return null;
        }

        const center = bounds.getCenter();

        if (
            !Number.isFinite(center.lat) ||
            !Number.isFinite(center.lng)
        ) {
            return null;
        }

        return [center.lat, center.lng];

    } catch (error) {

        console.warn(
            'Could not calculate district center:',
            error
        );

        return null;

    }

}


/* =====================================================
   8. LOAD INDIA DISTRICT BOUNDARIES
   ===================================================== */

async function loadDistrictCoordinates() {

    if (districtCoordinatesPromise) {
        return districtCoordinatesPromise;
    }

    districtCoordinatesPromise = (async () => {

        console.log(
            'Loading India district boundaries from geoBoundaries...'
        );

        const metadataResponse = await fetch(
            GEOBOUNDARIES_API
        );

        if (!metadataResponse.ok) {

            throw new Error(
                'Could not download geoBoundaries information. HTTP ' +
                metadataResponse.status
            );

        }

        const metadata = await metadataResponse.json();

        if (!metadata.simplifiedGeometryGeoJSON) {

            throw new Error(
                'geoBoundaries did not provide a simplified GeoJSON URL.'
            );

        }

        console.log(
            'Boundary source:',
            metadata.boundarySource
        );

        console.log(
            'Boundary year:',
            metadata.boundaryYearRepresented
        );

        console.log(
            'Boundary district count:',
            metadata.admUnitCount
        );

        const geojsonResponse = await fetch(
            metadata.simplifiedGeometryGeoJSON
        );

        if (!geojsonResponse.ok) {

            throw new Error(
                'Could not download district GeoJSON. HTTP ' +
                geojsonResponse.status
            );

        }

        const geojson = await geojsonResponse.json();

        if (
            !geojson ||
            !Array.isArray(geojson.features)
        ) {

            throw new Error(
                'Invalid district GeoJSON received.'
            );

        }

        let processed = 0;

        geojson.features.forEach(feature => {

            const properties = feature.properties || {};

            const districtName =
                properties.shapeName ||
                properties.NAME_2 ||
                properties.name ||
                properties.district ||
                properties.DISTRICT ||
                properties.dtname ||
                '';

            const stateName =
                properties.state ||
                properties.STATE ||
                properties.state_name ||
                properties.STATE_NAME ||
                properties.stname ||
                properties.ST_NM ||
                '';

            if (!districtName || !feature.geometry) {
                return;
            }

            const position = getFeatureCenter(feature);

            if (!position) {
                return;
            }

            saveDistrictCoordinate(
                stateName,
                districtName,
                position
            );

            processed++;

        });

        console.log(
            'District boundary features processed:',
            processed
        );

        console.log(
            'District names indexed:',
            districtCoordinatesByName.size
        );

        console.log(
            'District coordinates with state information:',
            districtCoordinates.size
        );

        if (processed === 0) {

            throw new Error(
                'No usable district features were found.'
            );

        }

        return districtCoordinatesByName;

    })();

    try {

        return await districtCoordinatesPromise;

    } catch (error) {

        districtCoordinatesPromise = null;
        throw error;

    }

}


/* =====================================================
   9. FIND MATCHING DISTRICT COORDINATE
   ===================================================== */

function findDistrictPosition(stateName, districtName) {

    const normalizedState =
        normalizeState(stateName);

    const normalizedDistrict =
        normalizeLocation(districtName);

    if (!normalizedDistrict) {
        return null;
    }

    const exactKey =
        normalizedState + '|' + normalizedDistrict;

    if (districtCoordinates.has(exactKey)) {
        return districtCoordinates.get(exactKey);
    }

    const matches =
        districtCoordinatesByName.get(normalizedDistrict);

    if (!matches || matches.length === 0) {
        return null;
    }

    if (matches.length === 1) {
        return matches[0].position;
    }

    const stateMatch = matches.find(item => {

        return item.state &&
            normalizeState(item.state) === normalizedState;

    });

    if (stateMatch) {
        return stateMatch.position;
    }

    return null;

}


/* =====================================================
   10. HTML ELEMENTS
   ===================================================== */

const state = document.getElementById('state');
const district = document.getElementById('district');
const category = document.getElementById('category');
const year = document.getElementById('year');

const applyButton = document.getElementById('apply');
const predictButton = document.getElementById('predict');
const uploadForm = document.getElementById('upload');
const resetButton = document.getElementById('reset');

const sourceBadge = document.getElementById('sourceBadge');
const recordCount = document.getElementById('recordCount');
const tableWrap = document.getElementById('tableWrap');
const prediction = document.getElementById('prediction');

let currentDataSource = 'Unknown data source';


/* =====================================================
   11. SAFE HTML OUTPUT
   ===================================================== */

function esc(value) {

    return String(value ?? '').replace(/[&<>"']/g, char => ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;'
    })[char]);

}


/* =====================================================
   12. DISPLAY DISTRICT MARKERS
   ===================================================== */

function displayDistrictMarkers(records) {

    markerLayer.clearLayers();

    const grouped = new Map();

    records.forEach(record => {

        const stateName = record.state;
        const districtName = record.district;
        const cases = Number(record.cases) || 0;

        if (!stateName || !districtName) {
            return;
        }

        const key =
            normalizeState(stateName) + '|' +
            normalizeLocation(districtName);

        if (!grouped.has(key)) {

            grouped.set(key, {
                state: stateName,
                district: districtName,
                cases: 0
            });

        }

        grouped.get(key).cases += cases;

    });

    let displayedMarkers = 0;
    let unmatchedDistricts = 0;

    grouped.forEach(item => {

        const position = findDistrictPosition(
            item.state,
            item.district
        );

        if (!position) {
            unmatchedDistricts++;
            return;
        }

        const marker = L.circleMarker(position, {

            radius: Math.min(
                18,
                5 + Math.sqrt(item.cases) / 5
            ),

            color: '#a51d18',
            weight: 2,
            fillColor: '#ef6b62',
            fillOpacity: 0.65

        });

        const sourceDescription =
            currentDataSource.startsWith('Synthetic')
                ? 'Synthetic demonstration count.'
                : 'Count from the imported dataset.';

        marker.bindPopup(`
            <div style="min-width:180px">
                <b>${esc(item.district)}</b>
                <br>
                State: ${esc(item.state)}
                <br>
                Cases:
                <b>${item.cases.toLocaleString('en-IN')}</b>
                <br><br>
                <small>
                    Approximate district reference point.
                    Not an actual crime incident location.
                    ${esc(sourceDescription)}
                </small>
            </div>
        `);

        marker.addTo(markerLayer);
        displayedMarkers++;

    });

    console.log(
        'District markers displayed:',
        displayedMarkers
    );

    console.log(
        'Districts without coordinate matches:',
        unmatchedDistricts
    );

    if (district.value !== 'All') {

        const selectedPosition = findDistrictPosition(
            state.value,
            district.value
        );

        if (selectedPosition) {
            map.setView(selectedPosition, 8);
        }

    }

    return {
        displayedMarkers,
        unmatchedDistricts
    };

}


/* =====================================================
   13. FALLBACK STATE MARKERS
   ===================================================== */

function displayStateFallbackMarkers(records) {

    markerLayer.clearLayers();

    const stateGroups = {};

    records.forEach(record => {

        const stateName = record.state;
        const cases = Number(record.cases) || 0;

        stateGroups[stateName] =
            (stateGroups[stateName] || 0) + cases;

    });

    Object.entries(stateGroups).forEach(
        ([stateName, cases]) => {

            const position = coords[stateName];

            if (!position) {
                return;
            }

            const marker = L.circleMarker(position, {

                radius: Math.min(
                    22,
                    5 + Math.sqrt(cases) / 5
                ),

                color: '#a51d18',
                weight: 2,
                fillColor: '#ef6b62',
                fillOpacity: 0.62

            });

            marker.bindPopup(`
                <b>${esc(stateName)}</b>
                <br>
                Cases: ${cases.toLocaleString('en-IN')}
                <br>
                <small>
                    State reference point only.
                    Not an incident location.
                </small>
            `);

            marker.addTo(markerLayer);

        }
    );

}


/* =====================================================
   14. ANALYTICS CHART VARIABLES
   ===================================================== */

let trendChartInstance = null;
let categoryChartInstance = null;
let districtChartInstance = null;
let stateChartInstance = null;


/* =====================================================
   15. DESTROY OLD CHARTS
   ===================================================== */

function destroyAnalyticsCharts() {

    [
        trendChartInstance,
        categoryChartInstance,
        districtChartInstance,
        stateChartInstance
    ].forEach(chart => {

        if (chart) {
            chart.destroy();
        }

    });

    trendChartInstance = null;
    categoryChartInstance = null;
    districtChartInstance = null;
    stateChartInstance = null;

}


/* =====================================================
   16. ANALYTICS MESSAGE
   ===================================================== */

function showAnalyticsMessage(message) {

    const element =
        document.getElementById('analyticsMessage');

    if (element) {
        element.textContent = message;
    }

}


/* =====================================================
   17. CREATE CHART
   ===================================================== */

function createAnalyticsChart(canvasId, config) {

    const canvas =
        document.getElementById(canvasId);

    if (!canvas || typeof Chart === 'undefined') {
        return null;
    }

    return new Chart(canvas, config);

}


/* =====================================================
   18. LOAD ANALYTICS DATA

   Uses the existing /api/data endpoint.
   No additional Flask endpoint is required.
   ===================================================== */

async function loadAnalytics() {

    const totalElement =
        document.getElementById('analyticsTotal');

    const sourceElement =
        document.getElementById('analyticsSource');

    if (typeof Chart === 'undefined') {

        showAnalyticsMessage(
            'Chart.js could not load. Check your internet connection and refresh.'
        );

        return;

    }

    showAnalyticsMessage('Updating analytics...');

    try {

        // The year filter is deliberately set to All
        // so the trend chart displays all historical years.

        const params = new URLSearchParams({

            state: state.value,
            district: district.value,
            category: category.value,
            year: 'All'

        });

        const response = await fetch(
            '/api/data?' + params.toString()
        );

        const data = await response.json();

        if (!response.ok || data.error) {

            throw new Error(
                data.error || 'Unable to load analytics.'
            );

        }

        const records = data.records || [];

        destroyAnalyticsCharts();

        if (sourceElement) {
            sourceElement.textContent =
                data.source || 'Unknown';
        }

        const totalCases = records.reduce(
            (sum, record) =>
                sum + (Number(record.cases) || 0),
            0
        );

        if (totalElement) {

            totalElement.textContent =
                totalCases.toLocaleString('en-IN');

        }

        if (records.length === 0) {

            showAnalyticsMessage(
                'No analytics data is available for the selected filters.'
            );

            return;

        }

        // Aggregate data for all four charts.

        const trendMap = new Map();
        const categoryMap = new Map();
        const districtMap = new Map();
        const stateMap = new Map();

        records.forEach(record => {

            const cases = Number(record.cases) || 0;

            const recordYear = String(record.year);

            const categoryName =
                record.category || 'Unknown';

            const districtName =
                record.district || 'Unknown';

            const stateName =
                record.state || 'Unknown';

            trendMap.set(
                recordYear,
                (trendMap.get(recordYear) || 0) + cases
            );

            categoryMap.set(
                categoryName,
                (categoryMap.get(categoryName) || 0) + cases
            );

            const districtLabel =
                districtName + ' (' + stateName + ')';

            districtMap.set(
                districtLabel,
                (districtMap.get(districtLabel) || 0) + cases
            );

            stateMap.set(
                stateName,
                (stateMap.get(stateName) || 0) + cases
            );

        });


        /* PREPARE CHART ARRAYS */

        const trend = [...trendMap.entries()]
            .map(([yearValue, cases]) => ({
                year: yearValue,
                cases
            }))
            .sort((a, b) =>
                Number(a.year) - Number(b.year)
            );

        const categories = [...categoryMap.entries()]
            .map(([categoryName, cases]) => ({
                category: categoryName,
                cases
            }))
            .sort((a, b) => b.cases - a.cases);

        const districts = [...districtMap.entries()]
            .map(([label, cases]) => ({
                label,
                cases
            }))
            .sort((a, b) => b.cases - a.cases)
            .slice(0, 10);

        const statesData = [...stateMap.entries()]
            .map(([stateName, cases]) => ({
                state: stateName,
                cases
            }))
            .sort((a, b) => b.cases - a.cases)
            .slice(0, 10);


        /* =================================================
           CHART 1: YEAR-WISE CRIME TREND
           ================================================= */

        trendChartInstance = createAnalyticsChart(
            'trendChart',
            {

                type: 'line',

                data: {

                    labels: trend.map(
                        item => item.year
                    ),

                    datasets: [{

                        label: 'Total cases',

                        data: trend.map(
                            item => item.cases
                        ),

                        borderColor: '#1769aa',

                        backgroundColor:
                            'rgba(23,105,170,0.15)',

                        borderWidth: 3,

                        pointRadius: 4,

                        tension: 0.3,

                        fill: true

                    }]

                },

                options: {

                    responsive: true,

                    maintainAspectRatio: false,

                    plugins: {

                        legend: {
                            display: true
                        }

                    },

                    scales: {

                        y: {

                            beginAtZero: true,

                            title: {
                                display: true,
                                text: 'Number of cases'
                            }

                        },

                        x: {

                            title: {
                                display: true,
                                text: 'Year'
                            }

                        }

                    }

                }

            }
        );


        /* =================================================
           CHART 2: CRIME CATEGORY COMPARISON
           ================================================= */

        categoryChartInstance = createAnalyticsChart(
            'categoryChart',
            {

                type: 'bar',

                data: {

                    labels: categories.map(
                        item => item.category
                    ),

                    datasets: [{

                        label: 'Cases by category',

                        data: categories.map(
                            item => item.cases
                        ),

                        backgroundColor: [
                            '#1769aa',
                            '#e76f51',
                            '#2a9d8f',
                            '#e9c46a',
                            '#6c63a8',
                            '#f28482',
                            '#457b9d',
                            '#8ab17d'
                        ],

                        borderWidth: 1

                    }]

                },

                options: {

                    responsive: true,

                    maintainAspectRatio: false,

                    plugins: {

                        legend: {
                            display: false
                        }

                    },

                    scales: {

                        y: {

                            beginAtZero: true,

                            title: {
                                display: true,
                                text: 'Number of cases'
                            }

                        }

                    }

                }

            }
        );


        /* =================================================
           CHART 3: TOP 10 DISTRICT HOTSPOTS
           ================================================= */

        districtChartInstance = createAnalyticsChart(
            'districtChart',
            {

                type: 'bar',

                data: {

                    labels: districts.map(
                        item => item.label
                    ),

                    datasets: [{

                        label: 'Total cases',

                        data: districts.map(
                            item => item.cases
                        ),

                        backgroundColor: '#e76f51',

                        borderWidth: 1

                    }]

                },

                options: {

                    indexAxis: 'y',

                    responsive: true,

                    maintainAspectRatio: false,

                    plugins: {

                        legend: {
                            display: false
                        }

                    },

                    scales: {

                        x: {

                            beginAtZero: true,

                            title: {
                                display: true,
                                text: 'Number of cases'
                            }

                        }

                    }

                }

            }
        );


        /* =================================================
           CHART 4: TOP 10 STATES
           ================================================= */

        stateChartInstance = createAnalyticsChart(
            'stateChart',
            {

                type: 'bar',

                data: {

                    labels: statesData.map(
                        item => item.state
                    ),

                    datasets: [{

                        label: 'Total cases',

                        data: statesData.map(
                            item => item.cases
                        ),

                        backgroundColor: '#2a9d8f',

                        borderWidth: 1

                    }]

                },

                options: {

                    indexAxis: 'y',

                    responsive: true,

                    maintainAspectRatio: false,

                    plugins: {

                        legend: {
                            display: false
                        }

                    },

                    scales: {

                        x: {

                            beginAtZero: true,

                            title: {
                                display: true,
                                text: 'Number of cases'
                            }

                        }

                    }

                }

            }
        );


        showAnalyticsMessage(
            'Analytics updated successfully. Rankings show aggregate case counts, not confirmed crime-risk levels.'
        );

    } catch (error) {

        console.error(
            'Analytics error:',
            error
        );

        showAnalyticsMessage(
            'Analytics error: ' + error.message
        );

    }

}


/* =====================================================
   19. LOAD DASHBOARD DATA
   ===================================================== */

async function loadDashboard() {

    try {

        const previousDistrict = district.value;
        const previousYear = year.value;

        const params = new URLSearchParams({

            state: state.value,
            district: previousDistrict,
            category: category.value,
            year: previousYear

        });

        const response = await fetch(
            '/api/data?' + params.toString()
        );

        const data = await response.json();

        if (!response.ok || data.error) {

            throw new Error(
                data.error || 'Unable to load dashboard data.'
            );

        }

        const records = Array.isArray(data.records)
            ? data.records
            : [];


        /* SOURCE INFORMATION */

        currentDataSource =
            data.source || 'Unknown data source';

        sourceBadge.textContent = currentDataSource;

        sourceBadge.style.background =
            currentDataSource.startsWith('Synthetic')
                ? '#fff1c7'
                : '#d9fbe7';


        /* RECORD COUNT */

        recordCount.textContent =
            Number(data.count ?? records.length)
                .toLocaleString('en-IN') + ' rows';


        /* UPDATE DISTRICT DROPDOWN */

        district.innerHTML =
            '<option value="All">All Districts</option>' +

            (data.districts || []).map(item => {

                return `
                    <option value="${esc(item)}">
                        ${esc(item)}
                    </option>
                `;

            }).join('');


        if (
            [...district.options].some(
                option => option.value === previousDistrict
            )
        ) {

            district.value = previousDistrict;

        }


        /* UPDATE YEAR DROPDOWN */

        year.innerHTML =
            '<option value="All">All Years</option>' +

            (data.years || []).map(item => {

                return `
                    <option value="${esc(item)}">
                        ${esc(item)}
                    </option>
                `;

            }).join('');


        if (
            [...year.options].some(
                option => option.value === previousYear
            )
        ) {

            year.value = previousYear;

        }


        /* LOAD DISTRICT BOUNDARIES */

        let districtMapAvailable = false;

        try {

            await loadDistrictCoordinates();

            districtMapAvailable = true;

        } catch (mapError) {

            console.error(
                'District coordinate loading failed:',
                mapError
            );

            console.warn(
                'Using state reference markers as fallback.'
            );

        }


        /* DISPLAY MAP MARKERS */

        if (districtMapAvailable) {

            displayDistrictMarkers(records);

        } else {

            displayStateFallbackMarkers(records);

        }


        /* DISPLAY RECORDS TABLE */

        const rows = records.slice(0, 300);

        const tableHTML = `

            <table>

                <thead>

                    <tr>
                        <th>State / UT</th>
                        <th>District</th>
                        <th>Year</th>
                        <th>Category</th>
                        <th>Cases</th>
                    </tr>

                </thead>

                <tbody>

                    ${rows.map(record => `

                        <tr>

                            <td>${esc(record.state)}</td>

                            <td>${esc(record.district)}</td>

                            <td>${esc(record.year)}</td>

                            <td>${esc(record.category)}</td>

                            <td>${esc(record.cases)}</td>

                        </tr>

                    `).join('')}

                </tbody>

            </table>

        `;

        tableWrap.innerHTML = tableHTML;


        /* UPDATE ANALYTICS */

        await loadAnalytics();


        /* UPDATE MAP SIZE */

        setTimeout(() => {
            map.invalidateSize(true);
        }, 150);


    } catch (error) {

        console.error(
            'Dashboard error:',
            error
        );

        alert(error.message);

    }

}


/* =====================================================
   20. APPLY FILTERS
   ===================================================== */

applyButton.addEventListener(
    'click',
    loadDashboard
);


/* UPDATE DISTRICTS WHEN STATE CHANGES */

state.addEventListener('change', () => {

    district.value = 'All';

    loadDashboard();

});


/* RELOAD WHEN DISTRICT CHANGES */

district.addEventListener(
    'change',
    loadDashboard
);


/* RELOAD WHEN CATEGORY CHANGES */

category.addEventListener(
    'change',
    loadDashboard
);


/* RELOAD WHEN YEAR CHANGES */

year.addEventListener(
    'change',
    loadDashboard
);


/* =====================================================
   21. MACHINE LEARNING PREDICTION
   ===================================================== */

predictButton.addEventListener(
    'click',
    async () => {

        prediction.textContent =
            'Calculating prediction...';

        predictButton.disabled = true;

        try {

            const response = await fetch(
                '/api/predict',
                {

                    method: 'POST',

                    headers: {
                        'Content-Type': 'application/json'
                    },

                    body: JSON.stringify({

                        state: state.value,

                        district: district.value,

                        category: category.value

                    })

                }
            );

            const data = await response.json();

            if (!response.ok || data.error) {

                throw new Error(
                    data.error || 'Prediction failed.'
                );

            }

            prediction.textContent =

                `Estimated ${data.predicted_cases} cases ` +
                `for ${data.year}. ` +

                `${data.note} ` +

                `Source: ${data.source}.`;

        } catch (error) {

            prediction.textContent =
                error.message;

        } finally {

            predictButton.disabled = false;

        }

    }
);


/* =====================================================
   22. CSV DATA UPLOAD
   ===================================================== */

uploadForm.addEventListener(
    'submit',
    async event => {

        event.preventDefault();

        const message =
            document.getElementById('uploadMsg');

        const fileInput =
            uploadForm.querySelector('input[type="file"]');

        if (!fileInput.files.length) {

            message.textContent =
                'Please select a CSV file first.';

            return;

        }

        message.textContent =
            'Uploading dataset...';

        try {

            const response = await fetch(
                '/api/import',
                {

                    method: 'POST',

                    body: new FormData(uploadForm)

                }
            );

            const data = await response.json();

            if (!response.ok || data.error) {

                throw new Error(
                    data.error || 'Upload failed.'
                );

            }

            message.textContent =
                `${data.message} Imported rows: ${data.rows}`;

            district.value = 'All';

            await loadDashboard();

        } catch (error) {

            message.textContent =
                error.message;

        }

    }
);


/* =====================================================
   23. RESET DATASET
   ===================================================== */

resetButton.addEventListener(
    'click',
    async () => {

        const message =
            document.getElementById('uploadMsg');

        if (
            !confirm(
                'Switch back to the built-in synthetic demo dataset?'
            )
        ) {

            return;

        }

        try {

            const response = await fetch(
                '/api/reset',
                {
                    method: 'POST'
                }
            );

            const data = await response.json();

            if (!response.ok || data.error) {

                throw new Error(
                    data.error || 'Reset failed.'
                );

            }

            message.textContent =
                data.message;

            district.value = 'All';
            category.value = 'All';
            year.value = 'All';

            await loadDashboard();

        } catch (error) {

            message.textContent =
                error.message;

        }

    }
);


/* =====================================================
   24. RESPONSIVE MAP
   ===================================================== */

window.addEventListener(
    'resize',
    () => {
        map.invalidateSize();
    }
);


/* =====================================================
   25. INITIALIZE DASHBOARD
   ===================================================== */

setTimeout(() => {

    map.invalidateSize(true);

}, 300);

loadDashboard();
