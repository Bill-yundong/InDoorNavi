import { useState, useMemo, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { FLOOR_CONFIGS } from '../../data/mockData';
import './MultiFloorSwitcher.css';

export interface MultiFloorSwitcherProps {
  currentFloor: number;
  onFloorChange: (floor: number) => void;
  collapsed?: boolean;
  onCollapsedChange?: (collapsed: boolean) => void;
}

interface FloorItem {
  level: number;
  name: string;
  color: string;
  index: number;
}

export function MultiFloorSwitcher({
  currentFloor,
  onFloorChange,
  collapsed = false,
  onCollapsedChange,
}: MultiFloorSwitcherProps) {
  const [isExpanded, setIsExpanded] = useState(!collapsed);
  const [hoveredFloor, setHoveredFloor] = useState<number | null>(null);

  const floors: FloorItem[] = useMemo(() => {
    return FLOOR_CONFIGS.map((config, index) => ({
      level: config.level,
      name: config.name,
      color: config.color,
      index,
    }));
  }, []);

  const currentIndex = useMemo(() => {
    return floors.findIndex((f) => f.level === currentFloor);
  }, [floors, currentFloor]);

  useEffect(() => {
    setIsExpanded(!collapsed);
  }, [collapsed]);

  const toggleExpand = () => {
    const newExpanded = !isExpanded;
    setIsExpanded(newExpanded);
    onCollapsedChange?.(!newExpanded);
  };

  const handleFloorClick = (floor: number) => {
    if (floor !== currentFloor) {
      onFloorChange(floor);
    }
  };

  const getPerspectiveStyle = (floorIndex: number) => {
    const isCurrent = floorIndex === currentIndex;
    const isHovered = floorIndex === hoveredFloor;
    const isAbove = floorIndex > currentIndex;

    if (!isExpanded) {
      return {
        y: 0,
        z: 0,
        rotateX: 0,
        scale: 1,
        opacity: 1,
      };
    }

    if (isCurrent) {
      return {
        y: 0,
        z: 100,
        rotateX: isHovered ? -5 : 0,
        scale: isHovered ? 1.05 : 1,
        opacity: 1,
      };
    }

    const distance = Math.abs(floorIndex - currentIndex);
    const maxDistance = Math.max(currentIndex, floors.length - 1 - currentIndex);
    const normalizedDistance = maxDistance > 0 ? distance / maxDistance : 0;

    if (isAbove) {
      return {
        y: -60 * distance,
        z: -40 * distance,
        rotateX: 30 + normalizedDistance * 20,
        scale: Math.max(0.7, 1 - normalizedDistance * 0.2),
        opacity: Math.max(0.4, 1 - normalizedDistance * 0.4),
      };
    }

    return {
      y: 60 * distance,
      z: -40 * distance,
      rotateX: -30 - normalizedDistance * 20,
      scale: Math.max(0.7, 1 - normalizedDistance * 0.2),
      opacity: Math.max(0.4, 1 - normalizedDistance * 0.4),
    };
  };

  const currentFloorData = floors[currentIndex] || floors[0];

  const variants = {
    collapsed: {
      height: '56px',
      width: '56px',
    },
    expanded: {
      height: 'auto',
      width: '200px',
    },
  };

  return (
    <motion.div
      className="floor-switcher"
      initial={isExpanded ? 'expanded' : 'collapsed'}
      animate={isExpanded ? 'expanded' : 'collapsed'}
      variants={variants}
      transition={{ type: 'spring', stiffness: 300, damping: 30 }}
    >
      <AnimatePresence mode="popLayout">
        {isExpanded ? (
          <motion.div
            className="floor-list"
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -20 }}
            transition={{ duration: 0.2 }}
            style={{ perspective: '1000px' }}
          >
            {floors.map((floor, index) => {
              const style = getPerspectiveStyle(index);
              const isActive = floor.level === currentFloor;
              const isHovered = hoveredFloor === floor.level;

              return (
                <motion.div
                  key={floor.level}
                  className={`floor-item ${isActive ? 'active' : ''} ${isHovered ? 'hovered' : ''}`}
                  initial={false}
                  animate={{
                    y: style.y,
                    z: style.z,
                    rotateX: style.rotateX,
                    scale: style.scale,
                    opacity: style.opacity,
                  }}
                  transition={{ type: 'spring', stiffness: 200, damping: 25 }}
                  onMouseEnter={() => setHoveredFloor(floor.level)}
                  onMouseLeave={() => setHoveredFloor(null)}
                  onClick={() => handleFloorClick(floor.level)}
                  style={{
                    transformStyle: 'preserve-3d',
                    background: `linear-gradient(135deg, ${floor.color}22, ${floor.color}44)`,
                    borderColor: isActive ? floor.color : 'transparent',
                  }}
                >
                  <div className="floor-item-content">
                    <div
                      className="floor-level"
                      style={{ color: floor.color }}
                    >
                      {floor.level > 0 ? `L${floor.level}` : `B${Math.abs(floor.level)}`}
                    </div>
                    <div className="floor-name">{floor.name}</div>
                  </div>
                  {isActive && (
                    <motion.div
                      className="active-indicator"
                      style={{ backgroundColor: floor.color }}
                      initial={{ scale: 0.5, opacity: 0 }}
                      animate={{ scale: 1, opacity: 1 }}
                      exit={{ scale: 0.5, opacity: 0 }}
                      transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                    />
                  )}
                </motion.div>
              );
            })}
          </motion.div>
        ) : (
          <motion.div
            className="floor-collapsed"
            initial={{ scale: 0.8, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            exit={{ scale: 0.8, opacity: 0 }}
            onClick={toggleExpand}
            style={{
              background: `linear-gradient(135deg, ${currentFloorData.color}33, ${currentFloorData.color}66)`,
              borderColor: currentFloorData.color,
            }}
          >
            <div
              className="floor-collapsed-level"
              style={{ color: currentFloorData.color }}
            >
              {currentFloorData.level > 0 ? `L${currentFloorData.level}` : `B${Math.abs(currentFloorData.level)}`}
            </div>
            <motion.div
              className="expand-icon"
              animate={{ rotate: isExpanded ? 180 : 0 }}
              transition={{ duration: 0.3 }}
            >
              ▼
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {isExpanded && (
        <motion.button
          className="collapse-toggle"
          onClick={toggleExpand}
          whileHover={{ scale: 1.05 }}
          whileTap={{ scale: 0.95 }}
        >
          收起
        </motion.button>
      )}
    </motion.div>
  );
}
