import { jsPDF } from 'jspdf';
import { useCadStore } from '../store/store';
import { useSettingsStore } from '../store/settingsStore';
import { useViewStore } from '../store/viewStore';
// import type { Vector2 } from '../types/schema';

export const exportToPdf = () => {
    const state = useCadStore.getState();
    const settings = useSettingsStore.getState();
    const view = useViewStore.getState(); // Get current view state
    const walls = Object.values(state.graph.elements.walls);
    const dimensions = Object.values(state.graph.elements.dimensions);

    // Initialize PDF (A4 Landscape)
    const doc = new jsPDF({
        orientation: 'landscape',
        unit: 'mm',
        format: 'a4'
    });

    // A4 Dimensions in mm
    const pageWidth = 297;
    const pageHeight = 210;
    const margin = 10;

    // Calculate Viewport Bounds in World Coordinates
    // Viewport Center
    const cx = view.width / 2;
    const cy = view.height / 2;
    const { pan, zoom } = view;

    // Helper: Screen to World (Replicated from Canvas2D for now)
    const screenToWorld = (sx: number, sy: number) => {
        return {
            x: (sx - cx - pan[0]) / zoom,
            y: -(sy - cy - pan[1]) / zoom
        };
    };

    // Get Corners of the Viewport
    const tl = screenToWorld(0, 0); // Top-Left
    const br = screenToWorld(view.width, view.height); // Bottom-Right

    // Define Export Bounds (The visible area)
    const minX = Math.min(tl.x, br.x);
    const maxX = Math.max(tl.x, br.x);
    const minY = Math.min(tl.y, br.y);
    const maxY = Math.max(tl.y, br.y);

    const contentWidth = maxX - minX;
    const contentHeight = maxY - minY;

    // Calculate Scale to Fit Page
    // World Units (m) to PDF Units (mm)
    const availWidth = pageWidth - margin * 2;
    const availHeight = pageHeight - margin * 2;

    const scaleX = availWidth / contentWidth;
    const scaleY = availHeight / contentHeight;
    const scale = Math.min(scaleX, scaleY); // mm per meter

    // World to PDF Transform
    // Map World bounds (minX, maxY) -> PDF (margin, margin) ?
    // Actually, center the content
    const worldCenterX = minX + contentWidth / 2;
    const worldCenterY = minY + contentHeight / 2;

    const pdfCenterX = pageWidth / 2;
    const pdfCenterY = pageHeight / 2;

    const worldToPdf = (x: number, y: number): [number, number] => {
        const dx = (x - worldCenterX) * scale;
        const dy = -(y - worldCenterY) * scale; // Flip Y
        return [pdfCenterX + dx, pdfCenterY + dy];
    };

    // Draw Title
    doc.setFontSize(16);
    doc.text('Viewport Export', margin, margin + 5);
    doc.setFontSize(10);
    doc.text(`Scale: 1:${(1000 / scale).toFixed(1)}`, margin, margin + 10);
    doc.text(`Date: ${new Date().toLocaleDateString()}`, margin, margin + 15);

    // Draw Walls
    doc.setLineWidth(0.5); // mm
    doc.setDrawColor(0, 0, 0); // Black

    walls.forEach(w => {
        const [x1, y1] = worldToPdf(w.start[0], w.start[1]);
        const [x2, y2] = worldToPdf(w.end[0], w.end[1]);
        doc.line(x1, y1, x2, y2);
    });

    // Draw Dimensions
    doc.setLineWidth(0.2);
    doc.setDrawColor(100, 100, 100); // Grey
    doc.setTextColor(100, 100, 100);
    doc.setFontSize(8);

    dimensions.forEach(dim => {
        const start = dim.start;
        const end = dim.end;
        const offset = dim.offset;

        // Calculate perpendicular for PDF drawing
        const dx = end[0] - start[0];
        const dy = end[1] - start[1];
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len === 0) return;

        const nx = -dy / len;
        const ny = dx / len;

        const o1x = start[0] + nx * offset;
        const o1y = start[1] + ny * offset;
        const o2x = end[0] + nx * offset;
        const o2y = end[1] + ny * offset;

        const [s1x, s1y] = worldToPdf(start[0], start[1]);
        const [e1x, e1y] = worldToPdf(end[0], end[1]);
        const [so1x, so1y] = worldToPdf(o1x, o1y);
        const [so2x, so2y] = worldToPdf(o2x, o2y);

        // Extension lines
        doc.line(s1x, s1y, so1x, so1y);
        doc.line(e1x, e1y, so2x, so2y);

        // Dimension line
        doc.line(so1x, so1y, so2x, so2y);

        // Text
        const text = dim.text || settings.toDisplay(len);
        const midX = (so1x + so2x) / 2;
        const midY = (so1y + so2y) / 2;
        doc.text(text, midX, midY - 2, { align: 'center' });
    });

    doc.save('drawing.pdf');
};
