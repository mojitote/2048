function HTMLActuator() {
  this.tileContainer    = document.querySelector(".tile-container");
  this.scoreContainer   = document.querySelector(".score-container");
  this.bestContainer    = document.querySelector(".best-container");
  this.messageContainer = document.querySelector(".game-message");
  this.eventContainer   = document.querySelector("#eventContainer");
  this.eventMessage     = document.querySelector("#eventMessage");
  this.frozenIndicator  = document.querySelector("#frozenIndicator");
  this.forbiddenDirection = document.querySelector("#forbiddenDirection");
  this.gravityReverse   = document.querySelector("#gravityReverse");
  this.luckyShield      = document.querySelector("#luckyShield");
  this.freezeSelector   = document.querySelector("#freezeSelector");
  this.eventLog         = document.querySelector("#eventLog");
  this.leaderboard      = document.querySelector("#leaderboard");
  this.leaderboardContent = document.querySelector("#leaderboardContent");
  this.leaderboardButton = document.querySelector("#leaderboardButton");
  this.closeLeaderboard = document.querySelector("#closeLeaderboard");
  this.gameModeSelector = document.querySelector("#gameModeSelector");

  this.score = 0;
  
  // Bind event listeners
  this.leaderboardButton.addEventListener("click", this.showLeaderboard.bind(this));
  this.closeLeaderboard.addEventListener("click", this.hideLeaderboard.bind(this));
}

HTMLActuator.prototype.actuate = function (grid, metadata) {
  var self = this;

  window.requestAnimationFrame(function () {
    self.clearContainer(self.tileContainer);

    grid.cells.forEach(function (column) {
      column.forEach(function (cell) {
        if (cell) {
          self.addTile(cell);
        }
      });
    });

    self.updateScore(metadata.score);
    self.updateBestScore(metadata.bestScore);

    if (metadata.terminated) {
      if (metadata.over) {
        self.message(false); // You lose
      } else if (metadata.won) {
        self.message(true); // You win!
      }
      self.showEventLog(metadata.eventLog);
    }

  });
};

// Continues the game (both restart and keep playing)
HTMLActuator.prototype.continueGame = function () {
  this.clearMessage();
};

HTMLActuator.prototype.clearContainer = function (container) {
  while (container.firstChild) {
    container.removeChild(container.firstChild);
  }
};

HTMLActuator.prototype.addTile = function (tile) {
  var self = this;

  var wrapper   = document.createElement("div");
  var inner     = document.createElement("div");
  var position  = tile.previousPosition || { x: tile.x, y: tile.y };
  var positionClass = this.positionClass(position);

  // We can't use classlist because it somehow glitches when replacing classes
  var classes = ["tile", positionClass];
  
  if (tile.isPoison) {
    classes.push("tile-poison");
  } else {
    classes.push("tile-" + tile.value);
    if (tile.value > 2048) classes.push("tile-super");
  }

  this.applyClasses(wrapper, classes);

  inner.classList.add("tile-inner");
  inner.textContent = tile.isPoison ? "X" : tile.value;

  if (tile.previousPosition) {
    // Make sure that the tile gets rendered in the previous position first
    window.requestAnimationFrame(function () {
      classes[2] = self.positionClass({ x: tile.x, y: tile.y });
      self.applyClasses(wrapper, classes); // Update the position
    });
  } else if (tile.mergedFrom) {
    classes.push("tile-merged");
    this.applyClasses(wrapper, classes);

    // Render the tiles that merged
    tile.mergedFrom.forEach(function (merged) {
      self.addTile(merged);
    });
  } else {
    classes.push("tile-new");
    this.applyClasses(wrapper, classes);
  }

  // Add the inner part of the tile to the wrapper
  wrapper.appendChild(inner);

  // Put the tile on the board
  this.tileContainer.appendChild(wrapper);
};

HTMLActuator.prototype.applyClasses = function (element, classes) {
  element.setAttribute("class", classes.join(" "));
};

HTMLActuator.prototype.normalizePosition = function (position) {
  return { x: position.x + 1, y: position.y + 1 };
};

HTMLActuator.prototype.positionClass = function (position) {
  position = this.normalizePosition(position);
  return "tile-position-" + position.x + "-" + position.y;
};

HTMLActuator.prototype.updateScore = function (score) {
  this.clearContainer(this.scoreContainer);

  var difference = score - this.score;
  this.score = score;

  this.scoreContainer.textContent = this.score;

  if (difference > 0) {
    var addition = document.createElement("div");
    addition.classList.add("score-addition");
    addition.textContent = "+" + difference;

    this.scoreContainer.appendChild(addition);
  }
};

HTMLActuator.prototype.updateBestScore = function (bestScore) {
  this.bestContainer.textContent = bestScore;
};

HTMLActuator.prototype.message = function (won) {
  var type    = won ? "game-won" : "game-over";
  var message = won ? "You win!" : "Game over!";

  this.messageContainer.classList.add(type);
  this.messageContainer.getElementsByTagName("p")[0].textContent = message;
};

HTMLActuator.prototype.clearMessage = function () {
  // IE only takes one value to remove at a time.
  this.messageContainer.classList.remove("game-won");
  this.messageContainer.classList.remove("game-over");
};

HTMLActuator.prototype.showEvent = function (eventName, isPositive) {
  var self = this;
  this.eventMessage.textContent = eventName;
  this.eventMessage.classList.add(isPositive ? "positive" : "negative");
  this.eventMessage.classList.add("show");
  
  setTimeout(function () {
    self.eventMessage.classList.remove("show");
    setTimeout(function () {
      self.eventMessage.classList.remove(isPositive ? "positive" : "negative");
    }, 300);
  }, 3000);
};

HTMLActuator.prototype.showEventLog = function (eventLog) {
  var logHTML = "<h3>Event Log</h3><ul>";
  eventLog.forEach(function (event) {
    logHTML += "<li class='" + (event.isPositive ? "positive" : "negative") + "'>" + event.name + "</li>";
  });
  logHTML += "</ul>";
  this.eventLog.innerHTML = logHTML;
  this.eventLog.classList.add("show");
};

HTMLActuator.prototype.hideEventLog = function () {
  this.eventLog.classList.remove("show");
};

HTMLActuator.prototype.showLeaderboard = function (leaderboardData) {
  // If no data is provided, get it from the storage manager
  if (!leaderboardData) {
    var gameManager = window.gameManager;
    if (gameManager) {
      leaderboardData = gameManager.getLeaderboard();
    } else {
      leaderboardData = [];
    }
  }
  
  var leaderboardHTML = "<table><tr><th>Rank</th><th>Score</th><th>Events</th><th>Time</th><th>Mode</th></tr>";
  leaderboardData.forEach(function (entry, index) {
    // Format time in seconds
    var timeInSeconds = Math.floor(entry.duration / 1000);
    var timeString = timeInSeconds + "s";
    
    // Get game mode name
    var modeName = entry.gameMode === 'event' ? 'Event Mode' : 'Doom Mode';
    
    leaderboardHTML += "<tr><td>" + (index + 1) + "</td><td>" + entry.score + "</td><td>" + entry.eventCount + "</td><td>" + timeString + "</td><td>" + modeName + "</td></tr>";
  });
  
  if (leaderboardData.length === 0) {
    leaderboardHTML += "<tr><td colspan='5'>No games played yet</td></tr>";
  }
  
  leaderboardHTML += "</table>";
  this.leaderboardContent.innerHTML = leaderboardHTML;
  this.leaderboard.classList.add("show");
};

HTMLActuator.prototype.hideLeaderboard = function () {
  this.leaderboard.classList.remove("show");
};

HTMLActuator.prototype.showFrozenLine = function (lineType, lineIndex) {
  this.frozenIndicator.textContent = lineType + " " + (lineIndex + 1) + " Frozen";
  this.frozenIndicator.classList.add("show");
};

HTMLActuator.prototype.hideFrozenLine = function () {
  this.frozenIndicator.classList.remove("show");
};

HTMLActuator.prototype.showForbiddenDirection = function (direction) {
  var directionText = { 0: "Up", 1: "Right", 2: "Down", 3: "Left" };
  this.forbiddenDirection.textContent = "Cannot move " + directionText[direction];
  this.forbiddenDirection.classList.add("show");
};

HTMLActuator.prototype.hideForbiddenDirection = function () {
  this.forbiddenDirection.classList.remove("show");
};

HTMLActuator.prototype.showGravityReverse = function () {
  this.gravityReverse.classList.add("show");
};

HTMLActuator.prototype.hideGravityReverse = function () {
  this.gravityReverse.classList.remove("show");
};

HTMLActuator.prototype.showLuckyShield = function () {
  this.luckyShield.classList.add("show");
};

HTMLActuator.prototype.hideLuckyShield = function () {
  this.luckyShield.classList.remove("show");
};

HTMLActuator.prototype.showFreezeSelector = function (callback) {
  var self = this;
  this.freezeSelector.classList.add("show");
  
  var buttons = this.freezeSelector.querySelectorAll("button");
  buttons.forEach(function (button) {
    // Remove existing click listeners
    var newButton = button.cloneNode(true);
    button.parentNode.replaceChild(newButton, button);
    
    // Add new click listener
    newButton.addEventListener("click", function () {
      var lineType = this.dataset.type;
      var lineIndex = parseInt(this.dataset.index);
      self.freezeSelector.classList.remove("show");
      callback(lineType, lineIndex);
    });
  });
};

HTMLActuator.prototype.hideFreezeSelector = function () {
  this.freezeSelector.classList.remove("show");
};

HTMLActuator.prototype.flashTile = function (x, y, color) {
  var tileElement = document.querySelector(".tile-position-" + (x + 1) + "-" + (y + 1));
  if (tileElement) {
    tileElement.classList.add("flash-" + color);
    setTimeout(function () {
      tileElement.classList.remove("flash-" + color);
    }, 1000);
  }
};

HTMLActuator.prototype.animateTileMerge = function (x1, y1, x2, y2) {
  // Animation for smart merge
  var tile1 = document.querySelector(".tile-position-" + (x1 + 1) + "-" + (y1 + 1));
  var tile2 = document.querySelector(".tile-position-" + (x2 + 1) + "-" + (y2 + 1));
  
  if (tile1 && tile2) {
    // Calculate middle position
    var rect1 = tile1.getBoundingClientRect();
    var rect2 = tile2.getBoundingClientRect();
    var middleX = (rect1.left + rect2.left) / 2;
    var middleY = (rect1.top + rect2.top) / 2;
    
    // Animate tiles flying to middle
    tile1.style.position = "fixed";
    tile1.style.left = rect1.left + "px";
    tile1.style.top = rect1.top + "px";
    tile2.style.position = "fixed";
    tile2.style.left = rect2.left + "px";
    tile2.style.top = rect2.top + "px";
    
    tile1.style.transition = "all 0.3s ease";
    tile2.style.transition = "all 0.3s ease";
    
    tile1.style.left = middleX + "px";
    tile1.style.top = middleY + "px";
    tile2.style.left = middleX + "px";
    tile2.style.top = middleY + "px";
    
    setTimeout(function () {
      // Remove the second tile
      tile2.remove();
      // Reset position of first tile
      tile1.style.position = "";
      tile1.style.left = "";
      tile1.style.top = "";
      tile1.style.transition = "";
      // Add merge animation
      tile1.classList.add("tile-merged");
      setTimeout(function () {
        tile1.classList.remove("tile-merged");
      }, 300);
    }, 300);
  }
};

HTMLActuator.prototype.animateTileSwap = function (x1, y1, x2, y2) {
  // Animation for tile swap
  var tile1 = document.querySelector(".tile-position-" + (x1 + 1) + "-" + (y1 + 1));
  var tile2 = document.querySelector(".tile-position-" + (x2 + 1) + "-" + (y2 + 1));
  
  if (tile1 && tile2) {
    var rect1 = tile1.getBoundingClientRect();
    var rect2 = tile2.getBoundingClientRect();
    
    // Swap positions
    tile1.style.position = "fixed";
    tile1.style.left = rect1.left + "px";
    tile1.style.top = rect1.top + "px";
    tile2.style.position = "fixed";
    tile2.style.left = rect2.left + "px";
    tile2.style.top = rect2.top + "px";
    
    tile1.style.transition = "all 0.3s ease";
    tile2.style.transition = "all 0.3s ease";
    
    tile1.style.left = rect2.left + "px";
    tile1.style.top = rect2.top + "px";
    tile2.style.left = rect1.left + "px";
    tile2.style.top = rect1.top + "px";
    
    setTimeout(function () {
      // Reset positions
      tile1.style.position = "";
      tile1.style.left = "";
      tile1.style.top = "";
      tile1.style.transition = "";
      tile2.style.position = "";
      tile2.style.left = "";
      tile2.style.top = "";
      tile2.style.transition = "";
    }, 300);
  }
};

HTMLActuator.prototype.shakeBoard = function () {
  // Board shake animation for forbidden moves
  var board = document.querySelector(".container");
  board.classList.add("shake");
  setTimeout(function () {
    board.classList.remove("shake");
  }, 500);
};
