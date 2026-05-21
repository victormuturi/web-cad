export function getSunPosition(date: Date, lat: number, lng: number) {
    // Simple implementation based on NOAA algorithm / PSA
    // Returns azimuth and altitude in degrees

    const PI = Math.PI;
    const RAD = PI / 180;
    const DEG = 180 / PI;

    // Calculate day of year
    const start = new Date(date.getFullYear(), 0, 0);
    const diff = date.getTime() - start.getTime();
    const oneDay = 1000 * 60 * 60 * 24;
    const dayOfYear = Math.floor(diff / oneDay);

    // Declination
    const declination = 23.45 * Math.sin(RAD * (360 / 365) * (dayOfYear - 81));

    // Equation of time
    const B = RAD * (360 / 365) * (dayOfYear - 81);
    const eot = 9.87 * Math.sin(2 * B) - 7.53 * Math.cos(B) - 1.5 * Math.sin(B);

    // Solar Time
    const hours = date.getHours() + date.getMinutes() / 60;
    // Correction for longitude and equation of time
    const timeCorrection = 4 * (lng - 15 * Math.round(lng / 15)) + eot; // Simplified time zone assumption
    const solarTime = hours + timeCorrection / 60;

    // Hour Angle
    const hourAngle = 15 * (solarTime - 12);

    // Altitude
    const sinAlt = Math.sin(RAD * lat) * Math.sin(RAD * declination) +
        Math.cos(RAD * lat) * Math.cos(RAD * declination) * Math.cos(RAD * hourAngle);
    const altitude = Math.asin(sinAlt) * DEG;

    // Azimuth
    const cosAz = (Math.sin(RAD * declination) - Math.sin(RAD * lat) * Math.sin(RAD * altitude)) /
        (Math.cos(RAD * lat) * Math.cos(RAD * altitude));
    let azimuth = Math.acos(Math.max(-1, Math.min(1, cosAz))) * DEG;

    if (hourAngle > 0) {
        azimuth = 360 - azimuth;
    }

    return { azimuth, altitude };
}

export function getSunPath(lat: number, lng: number) {
    // Generate points for the sun path for typical solstices and equinox
    // This is for the static visual arcs
    const dates = [
        new Date(2023, 5, 21), // Summer Solstice (June)
        new Date(2023, 2, 21), // Equinox (March)
        new Date(2023, 11, 21) // Winter Solstice (Dec)
    ];

    const paths = dates.map(date => {
        const points: { x: number, y: number, z: number }[] = [];
        for (let h = 6; h <= 18; h += 0.5) { // 6am to 6pm
            date.setHours(h);
            date.setMinutes((h % 1) * 60);
            const { azimuth, altitude } = getSunPosition(date, lat, lng);

            if (altitude > 0) {
                // Convert Az/Alt to Cartesian (Z-up)
                // Radius = 100m (arbitrary visual scale)
                const r = 100;
                // Azimuth 0 is North (Y+), but standard math is X+. Correct as needed.
                // Assuming North is Y+ in this CAD system? Usually CAD is Z-up. 
                // Let's assume North = Y+, East = X+.
                // Azimuth is usually clockwise from North.
                // x = r * cos(alt) * sin(az)
                // y = r * cos(alt) * cos(az)
                // z = r * sin(alt)

                const radAlt = altitude * Math.PI / 180;
                const radAz = azimuth * Math.PI / 180;

                const x = r * Math.cos(radAlt) * Math.sin(radAz);
                const y = r * Math.cos(radAlt) * Math.cos(radAz);
                const z = r * Math.sin(radAlt);

                points.push({ x, y, z });
            }
        }
        return points;
    });

    return paths;
}

export function parseWindData(epwContent: string): number[] | null {
    if (!epwContent) return null;

    const lines = epwContent.split('\n');
    let dataStart = 8; // EPW data usually starts after line 8

    // Simple heuristic to find data start if standard header size varies
    // Look for line starting with 4 numbers usually (Year, Month, Day, Hour)
    // But standard is 8 lines header.

    // We want 16 bins (N, NNE, NE ...) -> 360 / 16 = 22.5 deg per bin
    const bins = new Array(16).fill(0);
    let count = 0;

    for (let i = dataStart; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const parts = line.split(',');
        // Column 20 is Wind Dir (0-360), Column 21 is Wind Speed (m/s)
        // Check if we have enough columns
        if (parts.length < 22) continue;

        const dir = parseFloat(parts[20]);
        const speed = parseFloat(parts[21]);

        if (isNaN(dir) || isNaN(speed)) continue;

        // Bucket direction
        // 0 is North. 360 is North.
        // Bins centered on 0, 22.5, 45...
        // So bin 0 is 348.75 to 11.25

        let normalizedDir = dir % 360;
        if (normalizedDir < 0) normalizedDir += 360;

        // Shift by half bin width to center 0 at index 0
        const binIndex = Math.floor((normalizedDir + 11.25) / 22.5) % 16;

        bins[binIndex]++;
        count++;
    }

    if (count === 0) return null;

    return bins;
}

export function getDominantWind(epwContent: string): { direction: number, speed: number } | null {
    if (!epwContent) return null;

    const lines = epwContent.split('\n');
    let dataStart = 8;

    const bins = new Array(16).fill(0);
    const speedSum = new Array(16).fill(0);
    let totalCount = 0;

    for (let i = dataStart; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const parts = line.split(',');
        if (parts.length < 22) continue;

        const dir = parseFloat(parts[20]);
        const speed = parseFloat(parts[21]);

        if (isNaN(dir) || isNaN(speed)) continue;

        let normalizedDir = dir % 360;
        if (normalizedDir < 0) normalizedDir += 360;

        const binIndex = Math.floor((normalizedDir + 11.25) / 22.5) % 16;
        bins[binIndex]++;
        speedSum[binIndex] += speed;
        totalCount++;
    }

    if (totalCount === 0) return null;

    // Find bin with max counts
    let maxBin = 0;
    for (let i = 1; i < 16; i++) {
        if (bins[i] > bins[maxBin]) {
            maxBin = i;
        }
    }

    // Dominant direction is the center of the maxBin
    const dominantDir = maxBin * 22.5;
    // Average speed for that dominant direction
    const avgSpeed = bins[maxBin] > 0 ? speedSum[maxBin] / bins[maxBin] : 0;

    return { direction: dominantDir, speed: avgSpeed };
}
