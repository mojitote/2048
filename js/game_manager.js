function GameManager(size, InputManager, Actuator, StorageManager) {
  this.size           = size; // Size of the grid
  this.inputManager   = new InputManager;
  this.storageManager = new StorageManager;
  this.actuator       = new Actuator;

  this.startTiles     = 2;
  this.gameMode       = "normal"; // normal, event, doom
  this.eventLog       = [];
  this.luckyShield    = false;
  this.frozenLine     = null; // { type: 'row'/'column', index: 0-3 }
  this.forbiddenDirection = null;
  this.gravityReversed = false;
  this.startTime      = null;
  this.endTime        = null;

  this.inputManager.on("move", this.move.bind(this));
  this.inputManager.on("restart", this.restart.bind(this));
  this.inputManager.on("keepPlaying", this.keepPlaying.bind(this));

  this.setup();
}

// Restart the game
GameManager.prototype.restart = function () {
  this.storageManager.clearGameState();
  this.actuator.continueGame(); // Clear the game won/lost message
  this.setup();
};

// Keep playing after winning (allows going over 2048)
GameManager.prototype.keepPlaying = function () {
  this.keepPlaying = true;
  this.actuator.continueGame(); // Clear the game won/lost message
};

// Return true if the game is lost, or has won and the user hasn't kept playing
GameManager.prototype.isGameTerminated = function () {
  return this.over || (this.won && !this.keepPlaying);
};

// Set up the game
GameManager.prototype.setup = function () {
  var previousState = this.storageManager.getGameState();

  // Reload the game from a previous game if present
  if (previousState) {
    this.grid        = new Grid(previousState.grid.size,
                                previousState.grid.cells); // Reload grid
    this.score       = previousState.score;
    this.over        = previousState.over;
    this.won         = previousState.won;
    this.keepPlaying = previousState.keepPlaying;
    this.gameMode    = previousState.gameMode || "normal";
    this.eventLog    = previousState.eventLog || [];
    this.luckyShield = previousState.luckyShield || false;
    this.frozenLine  = previousState.frozenLine || null;
    this.forbiddenDirection = previousState.forbiddenDirection || null;
    this.gravityReversed = previousState.gravityReversed || false;
    this.startTime   = previousState.startTime || Date.now();
    this.endTime     = previousState.endTime || null;
  } else {
    this.grid        = new Grid(this.size);
    this.score       = 0;
    this.over        = false;
    this.won         = false;
    this.keepPlaying = false;
    this.eventLog    = [];
    this.luckyShield = false;
    this.frozenLine  = null;
    this.forbiddenDirection = null;
    this.gravityReversed = false;
    this.startTime   = Date.now();
    this.endTime     = null;

    // Add the initial tiles
    this.addStartTiles();
  }

  // Update the actuator
  this.actuate();
};

// Set up the initial tiles to start the game with
GameManager.prototype.addStartTiles = function () {
  for (var i = 0; i < this.startTiles; i++) {
    this.addRandomTile();
  }
};

// Adds a tile in a random position
GameManager.prototype.addRandomTile = function () {
  if (this.grid.cellsAvailable()) {
    var value = Math.random() < 0.9 ? 2 : 4;
    var tile = new Tile(this.grid.randomAvailableCell(), value);
    tile.isPoison = false; // Ensure regular tiles are not poison
    this.grid.insertTile(tile);
  }
};

// Sends the updated grid to the actuator
GameManager.prototype.actuate = function () {
  if (this.storageManager.getBestScore() < this.score) {
    this.storageManager.setBestScore(this.score);
  }

  // Clear the state when the game is over (game over only, not win)
  if (this.over) {
    this.storageManager.clearGameState();
  } else {
    this.storageManager.setGameState(this.serialize());
  }

  this.actuator.actuate(this.grid, {
    score:      this.score,
    over:       this.over,
    won:        this.won,
    bestScore:  this.storageManager.getBestScore(),
    terminated: this.isGameTerminated()
  });

};

// Represent the current game as an object
GameManager.prototype.serialize = function () {
  return {
    grid:        this.grid.serialize(),
    score:       this.score,
    over:        this.over,
    won:         this.won,
    keepPlaying: this.keepPlaying,
    gameMode:    this.gameMode,
    eventLog:    this.eventLog,
    luckyShield: this.luckyShield,
    frozenLine:  this.frozenLine,
    forbiddenDirection: this.forbiddenDirection,
    gravityReversed: this.gravityReversed,
    startTime:   this.startTime,
    endTime:     this.endTime
  };
};

// Save all tile positions and remove merger info
GameManager.prototype.prepareTiles = function () {
  this.grid.eachCell(function (x, y, tile) {
    if (tile) {
      tile.mergedFrom = null;
      tile.savePosition();
    }
  });
};

// Move a tile and its representation
GameManager.prototype.moveTile = function (tile, cell) {
  this.grid.cells[tile.x][tile.y] = null;
  this.grid.cells[cell.x][cell.y] = tile;
  tile.updatePosition(cell);
};

// Move tiles on the grid in the specified direction
GameManager.prototype.move = function (direction) {
  // 0: up, 1: right, 2: down, 3: left
  var self = this;

  if (this.isGameTerminated()) return; // Don't do anything if the game's over

  // Check if direction is forbidden
  if (this.forbiddenDirection !== null && direction === this.forbiddenDirection) {
    this.actuator.showForbiddenDirection(direction);
    this.actuator.shakeBoard();
    this.forbiddenDirection = null; // Reset forbidden direction after one move
    return;
  }

  // Reverse direction if gravity is reversed
  if (this.gravityReversed) {
    direction = this.reverseDirection(direction);
    this.gravityReversed = false;
    this.actuator.hideGravityReverse();
  }

  var cell, tile;

  var vector     = this.getVector(direction);
  var traversals = this.buildTraversals(vector);
  var moved      = false;

  // Save the current tile positions and remove merger information
  this.prepareTiles();

  // Traverse the grid in the right direction and move tiles
  traversals.x.forEach(function (x) {
    traversals.y.forEach(function (y) {
      // Skip frozen line
      if (self.frozenLine) {
        if (self.frozenLine.type === 'row' && y === self.frozenLine.index) {
          return;
        }
        if (self.frozenLine.type === 'column' && x === self.frozenLine.index) {
          return;
        }
      }

      cell = { x: x, y: y };
      tile = self.grid.cellContent(cell);

      if (tile) {
        var positions = self.findFarthestPosition(cell, vector);
        var next      = self.grid.cellContent(positions.next);

        // Only one merger per row traversal?
        if (next && next.value === tile.value && !next.mergedFrom && !next.isPoison && !tile.isPoison) {
          var merged = new Tile(positions.next, tile.value * 2);
          merged.mergedFrom = [tile, next];

          self.grid.insertTile(merged);
          self.grid.removeTile(tile);

          // Converge the two tiles' positions
          tile.updatePosition(positions.next);

          // Update the score
          self.score += merged.value;

          // The mighty 2048 tile
          if (merged.value === 2048) self.won = true;
        } else {
          self.moveTile(tile, positions.farthest);
        }

        if (!self.positionsEqual(cell, tile)) {
          moved = true; // The tile moved from its original cell!
        }
      }
    });
  });

  if (moved) {
    this.addRandomTile();

    if (!this.movesAvailable()) {
      this.over = true; // Game over!
      this.endTime = Date.now();
      this.saveToLeaderboard();
    }

    this.actuate();

    // Trigger random event if in event or doom mode
    if ((this.gameMode === 'event' || this.gameMode === 'doom') && Math.random() < 0.15) {
      this.triggerRandomEvent();
    }

    // Reset frozen line after one move
    if (this.frozenLine) {
      this.frozenLine = null;
      this.actuator.hideFrozenIndicator();
    }
  }
};

// Reverse direction
GameManager.prototype.reverseDirection = function (direction) {
  var reverseMap = { 0: 2, 1: 3, 2: 0, 3: 1 };
  return reverseMap[direction];
};

// Trigger random event
GameManager.prototype.triggerRandomEvent = function () {
  // Determine event type based on game mode
  var isPositive;
  if (this.gameMode === 'event') {
    isPositive = Math.random() < 0.6; // 3:2 ratio
  } else if (this.gameMode === 'doom') {
    isPositive = Math.random() < 0.2; // 1:4 ratio
  }

  // Check if lucky shield is active
  if (!isPositive && this.luckyShield) {
    this.luckyShield = false;
    this.actuator.hideLuckyShield();
    this.logEvent('Lucky Shield', 'positive');
    this.actuator.showEvent('Lucky Shield activated! Negative event canceled.', true);
    return;
  }

  // Select random event
  if (isPositive) {
    this.triggerPositiveEvent();
  } else {
    this.triggerNegativeEvent();
  }
};

// Trigger positive event
GameManager.prototype.triggerPositiveEvent = function () {
  var events = ['luckyDouble', 'refreshReward', 'freezeLine', 'smartMerge', 'luckyShield'];
  var event = events[Math.floor(Math.random() * events.length)];

  switch (event) {
    case 'luckyDouble':
      this.luckyDouble();
      break;
    case 'refreshReward':
      this.refreshReward();
      break;
    case 'freezeLine':
      this.freezeLine();
      break;
    case 'smartMerge':
      this.smartMerge();
      break;
    case 'luckyShield':
      this.activateLuckyShield();
      break;
  }
};

// Trigger negative event
GameManager.prototype.triggerNegativeEvent = function () {
  var events = ['poisonTile', 'numberBackward', 'randomForbid', 'numberChaos', 'gravityReverse'];
  var event = events[Math.floor(Math.random() * events.length)];

  switch (event) {
    case 'poisonTile':
      this.createPoisonTile();
      break;
    case 'numberBackward':
      this.numberBackward();
      break;
    case 'randomForbid':
      this.randomForbid();
      break;
    case 'numberChaos':
      this.numberChaos();
      break;
    case 'gravityReverse':
      this.gravityReverse();
      break;
  }
};

// Lucky Double event
GameManager.prototype.luckyDouble = function () {
  var tiles = [];
  this.grid.eachCell(function (x, y, tile) {
    if (tile && !tile.isPoison) {
      tiles.push(tile);
    }
  });

  if (tiles.length > 0) {
    var randomTile = tiles[Math.floor(Math.random() * tiles.length)];
    randomTile.value *= 2;
    this.actuator.flashTile(randomTile.x, randomTile.y, 'golden');
    this.logEvent('Lucky Double', 'positive');
    this.actuator.showEvent('Lucky Double! A tile value doubled.', true);
    this.actuate();
  }
};

// Refresh Reward event
GameManager.prototype.refreshReward = function () {
  if (this.grid.cellsAvailable()) {
    var probabilities = [
      { value: 8, chance: 0.5 },
      { value: 16, chance: 0.3 },
      { value: 32, chance: 0.15 },
      { value: 64, chance: 0.05 }
    ];

    var random = Math.random();
    var value = 8;

    for (var i = 0; i < probabilities.length; i++) {
      if (random < probabilities[i].chance) {
        value = probabilities[i].value;
        break;
      }
      random -= probabilities[i].chance;
    }

    var cell = this.grid.randomAvailableCell();
    var tile = new Tile(cell, value);
    this.grid.insertTile(tile);
    this.logEvent('Refresh Reward', 'positive');
    this.actuator.showEvent('Refresh Reward! A high value tile appeared.', true);
    this.actuate();
  }
};

// Freeze Line event
GameManager.prototype.freezeLine = function () {
  var self = this;
  this.actuator.showFreezeSelector(function (lineType, lineIndex) {
    self.selectFreezeLine(lineType, lineIndex);
  });
  this.logEvent('Freeze Line', 'positive');
  this.actuator.showEvent('Freeze Line! Choose a row or column to freeze.', true);
};

// Smart Merge event
GameManager.prototype.smartMerge = function () {
  var maxValue = 0;
  var maxTiles = [];

  // Find all tiles with the maximum value
  this.grid.eachCell(function (x, y, tile) {
    if (tile && !tile.isPoison) {
      if (tile.value > maxValue) {
        maxValue = tile.value;
        maxTiles = [tile];
      } else if (tile.value === maxValue) {
        maxTiles.push(tile);
      }
    }
  });

  // If there are at least two tiles with the same maximum value, merge them
  if (maxTiles.length >= 2) {
    var tile1 = maxTiles[0];
    var tile2 = maxTiles[1];

    // Move both tiles to the center position
    var centerX = Math.floor((tile1.x + tile2.x) / 2);
    var centerY = Math.floor((tile1.y + tile2.y) / 2);

    // Create merged tile
    var merged = new Tile({ x: centerX, y: centerY }, maxValue * 2);
    merged.mergedFrom = [tile1, tile2];

    // Remove original tiles
    this.grid.removeTile(tile1);
    this.grid.removeTile(tile2);

    // Insert merged tile
    this.grid.insertTile(merged);

    // Update score
    this.score += merged.value;

    // Animate tiles flying to center
    this.actuator.animateTileMerge(tile1.x, tile1.y, tile2.x, tile2.y);

    this.logEvent('Smart Merge', 'positive');
    this.actuator.showEvent('Smart Merge! Two highest value tiles merged.', true);
    this.actuate();
  }
};

// Activate Lucky Shield event
GameManager.prototype.activateLuckyShield = function () {
  this.luckyShield = true;
  this.actuator.showLuckyShield();
  this.logEvent('Lucky Shield', 'positive');
  this.actuator.showEvent('Lucky Shield! Next negative event will be canceled.', true);
};

// Create Poison Tile event
GameManager.prototype.createPoisonTile = function () {
  if (this.grid.cellsAvailable()) {
    var cell = this.grid.randomAvailableCell();
    var tile = new Tile(cell, 'X');
    tile.isPoison = true;
    this.grid.insertTile(tile);
    this.logEvent('Poison Tile', 'negative');
    this.actuator.showEvent('Poison Tile! A poison tile appeared.', false);
    this.actuate();
  }
};

// Number Backward event
GameManager.prototype.numberBackward = function () {
  var tiles = [];
  this.grid.eachCell(function (x, y, tile) {
    if (tile && !tile.isPoison && tile.value > 2) {
      tiles.push(tile);
    }
  });

  if (tiles.length > 0) {
    var randomTile = tiles[Math.floor(Math.random() * tiles.length)];
    randomTile.value = Math.floor(randomTile.value / 2);
    this.actuator.flashTile(randomTile.x, randomTile.y, 'darkRed');
    this.logEvent('Number Backward', 'negative');
    this.actuator.showEvent('Number Backward! A tile value halved.', false);
    this.actuate();
  }
};

// Random Forbid event
GameManager.prototype.randomForbid = function () {
  var directions = [0, 1, 2, 3];
  this.forbiddenDirection = directions[Math.floor(Math.random() * directions.length)];
  this.actuator.showForbiddenDirection(this.forbiddenDirection);
  this.logEvent('Random Forbid', 'negative');
  this.actuator.showEvent('Random Forbid! A direction is forbidden.', false);
};

// Number Chaos event
GameManager.prototype.numberChaos = function () {
  var tiles = [];
  this.grid.eachCell(function (x, y, tile) {
    if (tile && !tile.isPoison) {
      tiles.push(tile);
    }
  });

  if (tiles.length >= 2) {
    // Select two tiles with largest value difference
    var maxDifference = 0;
    var tile1, tile2;

    for (var i = 0; i < tiles.length; i++) {
      for (var j = i + 1; j < tiles.length; j++) {
        var difference = Math.abs(tiles[i].value - tiles[j].value);
        if (difference > maxDifference) {
          maxDifference = difference;
          tile1 = tiles[i];
          tile2 = tiles[j];
        }
      }
    }

    // Save positions for animation
    var x1 = tile1.x, y1 = tile1.y;
    var x2 = tile2.x, y2 = tile2.y;

    // Swap their positions
    var tempX = tile1.x;
    var tempY = tile1.y;
    
    this.grid.cells[tile1.x][tile1.y] = null;
    this.grid.cells[tile2.x][tile2.y] = null;
    
    tile1.x = tile2.x;
    tile1.y = tile2.y;
    tile2.x = tempX;
    tile2.y = tempY;
    
    this.grid.cells[tile1.x][tile1.y] = tile1;
    this.grid.cells[tile2.x][tile2.y] = tile2;

    this.actuator.animateTileSwap(x1, y1, x2, y2);
    this.logEvent('Number Chaos', 'negative');
    this.actuator.showEvent('Number Chaos! Two tiles swapped positions.', false);
    this.actuate();
  }
};

// Gravity Reverse event
GameManager.prototype.gravityReverse = function () {
  this.gravityReversed = true;
  this.actuator.showGravityReverse();
  this.logEvent('Gravity Reverse', 'negative');
  this.actuator.showEvent('Gravity Reverse! Next move direction will be reversed.', false);
};

// Log event
GameManager.prototype.logEvent = function (eventName, type) {
  this.eventLog.push({ name: eventName, type: type, timestamp: Date.now() });
};

// Save game to leaderboard
GameManager.prototype.saveToLeaderboard = function () {
  if (this.gameMode === 'normal') return;

  var gameDuration = this.endTime - this.startTime;
  var leaderboardEntry = {
    score: this.score,
    eventCount: this.eventLog.length,
    duration: gameDuration,
    timestamp: Date.now(),
    gameMode: this.gameMode
  };

  var leaderboard = this.storageManager.getLeaderboard() || [];
  leaderboard.push(leaderboardEntry);
  
  // Keep only top 10 entries
  leaderboard.sort(function (a, b) {
    return b.score - a.score;
  });
  if (leaderboard.length > 10) {
    leaderboard = leaderboard.slice(0, 10);
  }

  this.storageManager.setLeaderboard(leaderboard);
};

// Set game mode
GameManager.prototype.setGameMode = function (mode) {
  this.gameMode = mode;
  this.restart();
};

// Select freeze line
GameManager.prototype.selectFreezeLine = function (type, index) {
  this.frozenLine = { type: type, index: index };
  this.actuator.hideFreezeSelector();
  this.actuator.showFrozenLine(type, index);
};

// Get leaderboard
GameManager.prototype.getLeaderboard = function () {
  return this.storageManager.getLeaderboard() || [];
};

// Clear event log
GameManager.prototype.clearEventLog = function () {
  this.eventLog = [];
}

// Get the vector representing the chosen direction
GameManager.prototype.getVector = function (direction) {
  // Vectors representing tile movement
  var map = {
    0: { x: 0,  y: -1 }, // Up
    1: { x: 1,  y: 0 },  // Right
    2: { x: 0,  y: 1 },  // Down
    3: { x: -1, y: 0 }   // Left
  };

  return map[direction];
};

// Build a list of positions to traverse in the right order
GameManager.prototype.buildTraversals = function (vector) {
  var traversals = { x: [], y: [] };

  for (var pos = 0; pos < this.size; pos++) {
    traversals.x.push(pos);
    traversals.y.push(pos);
  }

  // Always traverse from the farthest cell in the chosen direction
  if (vector.x === 1) traversals.x = traversals.x.reverse();
  if (vector.y === 1) traversals.y = traversals.y.reverse();

  return traversals;
};

GameManager.prototype.findFarthestPosition = function (cell, vector) {
  var previous;

  // Progress towards the vector direction until an obstacle is found
  do {
    previous = cell;
    cell     = { x: previous.x + vector.x, y: previous.y + vector.y };
  } while (this.grid.withinBounds(cell) &&
           this.grid.cellAvailable(cell));

  return {
    farthest: previous,
    next: cell // Used to check if a merge is required
  };
};

GameManager.prototype.movesAvailable = function () {
  return this.grid.cellsAvailable() || this.tileMatchesAvailable();
};

// Check for available matches between tiles (more expensive check)
GameManager.prototype.tileMatchesAvailable = function () {
  var self = this;

  var tile;

  for (var x = 0; x < this.size; x++) {
    for (var y = 0; y < this.size; y++) {
      tile = this.grid.cellContent({ x: x, y: y });

      if (tile) {
        for (var direction = 0; direction < 4; direction++) {
          var vector = self.getVector(direction);
          var cell   = { x: x + vector.x, y: y + vector.y };

          var other  = self.grid.cellContent(cell);

          if (other && other.value === tile.value) {
            return true; // These two tiles can be merged
          }
        }
      }
    }
  }

  return false;
};

GameManager.prototype.positionsEqual = function (first, second) {
  return first.x === second.x && first.y === second.y;
};
