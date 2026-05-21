import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { UrbanAnalysisLab } from './components/UrbanAnalysisLab';
import LandingPage from './LandingPage';

function App() {
    return (
        <Router>
            <Routes>
                <Route path="/" element={<LandingPage />} />
                <Route path="/project/:projectId/*" element={<UrbanAnalysisLab onClose={() => {}} />} />
            </Routes>
        </Router>
    );
}

export default App;
