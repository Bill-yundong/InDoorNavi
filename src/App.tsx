import { useState, useRef, useCallback, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useMap } from './hooks/useMap';
import { usePDR } from './hooks/usePDR';
import { MultiFloorSwitcher } from './components/MultiFloorSwitcher/MultiFloorSwitcher';
import { Compass } from './components/Compass/Compass';
import { FLOOR_CONFIGS } from './data/mockData';
import './App.css';

function App() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [showDebug, setShowDebug] = useState(false);
  const [floorSwitcherCollapsed, setFloorSwitcherCollapsed] = useState(false);
  const [stepCountInput, setStepCountInput] = useState<string>('10');
  const [headingInput, setHeadingInput] = useState<string>('0');
  const [stepLengthInput, setStepLengthInput] = useState<string>('0.75');

  const map = useMap(canvasRef, {
    initialCenter: { x: 128, y: 128 },
    initialZoom: 2,
    initialFloor: 0,
  });

  const pdr = usePDR({
    initialPosition: { x: 128, y: 128 },
    stepLength: 0.75,
  });

  const handleFloorChange = useCallback((floor: number) => {
    map.setFloor(floor);
  }, [map]);

  const handleCompassClick = useCallback(() => {
    map.setRotation(0);
  }, [map]);

  const handleSimulateStep = useCallback(() => {
    pdr.simulateStep();
  }, [pdr]);

  const handleResetPosition = useCallback(() => {
    pdr.reset({ x: 128, y: 128 });
    map.setCenter({ x: 128, y: 128 });
  }, [pdr, map]);

  const handleRandomHeading = useCallback(() => {
    const randomHeading = Math.random() * Math.PI * 2;
    map.setRotation(randomHeading);
  }, [map]);

  const handleSetHeading = useCallback(() => {
    const degrees = parseFloat(headingInput);
    if (!isNaN(degrees)) {
      const radians = (degrees * Math.PI) / 180;
      pdr.setHeading(radians);
      map.setRotation(radians);
    }
  }, [headingInput, pdr, map]);

  const handleSimulateSteps = useCallback(() => {
    const count = parseInt(stepCountInput, 10);
    if (!isNaN(count) && count > 0) {
      pdr.simulateSteps(count);
    }
  }, [stepCountInput, pdr]);

  const handleSetStepLength = useCallback(() => {
    const length = parseFloat(stepLengthInput);
    if (!isNaN(length) && length > 0) {
      pdr.setStepLength(length);
    }
  }, [stepLengthInput, pdr]);

  const handleDirectionUp = useCallback(() => {
    const direction = 0;
    pdr.setHeading(direction);
    map.setRotation(direction);
  }, [pdr, map]);

  const handleDirectionDown = useCallback(() => {
    const direction = Math.PI;
    pdr.setHeading(direction);
    map.setRotation(direction);
  }, [pdr, map]);

  const handleDirectionLeft = useCallback(() => {
    const direction = -Math.PI / 2;
    pdr.setHeading(direction);
    map.setRotation(direction);
  }, [pdr, map]);

  const handleDirectionRight = useCallback(() => {
    const direction = Math.PI / 2;
    pdr.setHeading(direction);
    map.setRotation(direction);
  }, [pdr, map]);

  const handleZoomIn = useCallback(() => {
    map.setZoom(map.viewport.zoom + 0.5);
  }, [map]);

  const handleZoomOut = useCallback(() => {
    map.setZoom(map.viewport.zoom - 0.5);
  }, [map]);

  useEffect(() => {
    if (pdr.isReady) {
      map.setCenter(pdr.position);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pdr.position.x, pdr.position.y, pdr.isReady]);

  const confidenceColor =
    pdr.confidence > 0.7
      ? '#4ade80'
      : pdr.confidence > 0.4
        ? '#fbbf24'
        : '#ef4444';

  return (
    <div className="app">
      <div className="map-container">
        <canvas
          ref={canvasRef}
          className={`map-canvas ${map.isDragging ? 'dragging' : ''}`}
          onMouseDown={map.handleMouseDown}
          onMouseMove={map.handleMouseMove}
          onMouseUp={map.handleMouseUp}
          onMouseLeave={map.handleMouseLeave}
          onWheel={map.handleWheel}
          onClick={map.handleClick}
          style={{ cursor: map.isDragging ? 'grabbing' : 'grab' }}
        />

        <AnimatePresence>
          {!map.isReady && (
            <motion.div
              className="map-loading"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              <div className="loading-spinner"></div>
              <p>初始化地图引擎...</p>
            </motion.div>
          )}
        </AnimatePresence>

        <div className="map-overlay">
          <motion.div
            className="header"
            initial={{ y: -20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.2 }}
          >
            <div className="title">
              <h1>InDoorNavi</h1>
              <p>室内精准导航系统</p>
            </div>
            <div className="status-bar">
              <div className="status-item">
                <span className="status-label">楼层</span>
                <span className="status-value">
                  {FLOOR_CONFIGS.find((f) => f.level === map.viewport.floor)?.name || '未知'}
                </span>
              </div>
              <div className="status-item">
                <span className="status-label">缩放</span>
                <span className="status-value">{map.viewport.zoom.toFixed(1)}x</span>
              </div>
              <div className="status-item">
                <span className="status-label">定位置信度</span>
                <span
                  className="status-value"
                  style={{ color: confidenceColor }}
                >
                  {(pdr.confidence * 100).toFixed(0)}%
                </span>
              </div>
            </div>
          </motion.div>

          <motion.div
            className="floor-switcher-container"
            initial={{ x: 20, opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            transition={{ delay: 0.4 }}
          >
            <MultiFloorSwitcher
              currentFloor={map.viewport.floor}
              onFloorChange={handleFloorChange}
              collapsed={floorSwitcherCollapsed}
              onCollapsedChange={setFloorSwitcherCollapsed}
            />
          </motion.div>

          <motion.div
            className="compass-container"
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.5, type: 'spring' }}
          >
            <Compass
              heading={map.viewport.rotation}
              onHeadingClick={handleCompassClick}
              size={72}
            />
          </motion.div>

          <motion.div
            className="zoom-controls"
            initial={{ scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.6 }}
          >
            <motion.button
              className="zoom-btn"
              onClick={handleZoomIn}
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.95 }}
            >
              +
            </motion.button>
            <div className="zoom-divider"></div>
            <motion.button
              className="zoom-btn"
              onClick={handleZoomOut}
              whileHover={{ scale: 1.1 }}
              whileTap={{ scale: 0.95 }}
            >
              -
            </motion.button>
          </motion.div>

          <motion.div
            className="controls-panel"
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            transition={{ delay: 0.7 }}
          >
            <div className="controls-header">
              <h3>PDR 定位控制</h3>
              <button
                className="debug-toggle"
                onClick={() => setShowDebug(!showDebug)}
              >
                {showDebug ? '隐藏' : '显示'}详情
              </button>
            </div>

            <div className="controls-grid">
              <motion.button
                className="control-btn primary"
                onClick={handleSimulateStep}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
              >
                模拟步进行走
              </motion.button>
              <motion.button
                className="control-btn"
                onClick={handleResetPosition}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
              >
                重置位置
              </motion.button>
              <motion.button
                className="control-btn"
                onClick={handleRandomHeading}
                whileHover={{ scale: 1.05 }}
                whileTap={{ scale: 0.95 }}
              >
                随机旋转
              </motion.button>
            </div>

            <div className="simulation-controls">
              <h4>模拟控制</h4>

              <div className="direction-controls">
                <div className="direction-label">方向控制</div>
                <div className="direction-grid">
                  <div className="direction-cell"></div>
                  <motion.button
                    className="direction-btn"
                    onClick={handleDirectionUp}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                  >
                    ↑
                  </motion.button>
                  <div className="direction-cell"></div>
                  <motion.button
                    className="direction-btn"
                    onClick={handleDirectionLeft}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                  >
                    ←
                  </motion.button>
                  <div className="direction-cell"></div>
                  <motion.button
                    className="direction-btn"
                    onClick={handleDirectionRight}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                  >
                    →
                  </motion.button>
                  <div className="direction-cell"></div>
                  <motion.button
                    className="direction-btn"
                    onClick={handleDirectionDown}
                    whileHover={{ scale: 1.1 }}
                    whileTap={{ scale: 0.9 }}
                  >
                    ↓
                  </motion.button>
                  <div className="direction-cell"></div>
                </div>
              </div>

              <div className="control-group">
                <label className="control-label">
                  航向角度 (°):
                  <input
                    type="number"
                    className="control-input"
                    value={headingInput}
                    onChange={(e) => setHeadingInput(e.target.value)}
                    min="0"
                    max="360"
                  />
                </label>
                <motion.button
                  className="control-btn small"
                  onClick={handleSetHeading}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  设置航向
                </motion.button>
              </div>

              <div className="control-group">
                <label className="control-label">
                  模拟步数:
                  <input
                    type="number"
                    className="control-input"
                    value={stepCountInput}
                    onChange={(e) => setStepCountInput(e.target.value)}
                    min="1"
                    max="1000"
                  />
                </label>
                <motion.button
                  className="control-btn primary small"
                  onClick={handleSimulateSteps}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  模拟多步
                </motion.button>
              </div>

              <div className="control-group">
                <label className="control-label">
                  步长 (米):
                  <input
                    type="number"
                    className="control-input"
                    value={stepLengthInput}
                    onChange={(e) => setStepLengthInput(e.target.value)}
                    min="0.1"
                    max="3"
                    step="0.1"
                  />
                </label>
                <motion.button
                  className="control-btn small"
                  onClick={handleSetStepLength}
                  whileHover={{ scale: 1.05 }}
                  whileTap={{ scale: 0.95 }}
                >
                  设置步长
                </motion.button>
              </div>
            </div>

            <AnimatePresence>
              {showDebug && (
                <motion.div
                  className="debug-info"
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={{ duration: 0.3 }}
                >
                  <div className="debug-grid">
                    <div className="debug-item">
                      <span className="debug-label">位置 X:</span>
                      <span className="debug-value">{pdr.position.x.toFixed(2)}</span>
                    </div>
                    <div className="debug-item">
                      <span className="debug-label">位置 Y:</span>
                      <span className="debug-value">{pdr.position.y.toFixed(2)}</span>
                    </div>
                    <div className="debug-item">
                      <span className="debug-label">航向角:</span>
                      <span className="debug-value">
                        {((pdr.heading * 180) / Math.PI).toFixed(1)}°
                      </span>
                    </div>
                    <div className="debug-item">
                      <span className="debug-label">步数:</span>
                      <span className="debug-value">{pdr.stepCount}</span>
                    </div>
                    <div className="debug-item">
                      <span className="debug-label">已加载瓦片:</span>
                      <span className="debug-value">{map.loadedTiles}</span>
                    </div>
                    <div className="debug-item">
                      <span className="debug-label">地图中心:</span>
                      <span className="debug-value">
                        ({map.viewport.center.x.toFixed(1)}, {map.viewport.center.y.toFixed(1)})
                      </span>
                    </div>
                  </div>

                  {pdr.healingMessages.length > 0 && (
                    <div className="healing-logs">
                      <h4>自愈事件日志:</h4>
                      <ul>
                        {pdr.healingMessages.map((msg, index) => (
                          <li key={index}>{msg}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </div>
      </div>
    </div>
  );
}

export default App;
