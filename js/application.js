// Wait till the browser is ready to render the game (avoids glitches)
window.requestAnimationFrame(function () {
  window.gameManager = new GameManager(4, KeyboardInputManager, HTMLActuator, LocalStorageManager);
  
  // Add game mode selector event listeners
  var modeButtons = document.querySelectorAll('.mode-button');
  modeButtons.forEach(function (button) {
    button.addEventListener('click', function () {
      var mode = this.dataset.mode;
      window.gameManager.setGameMode(mode);
      
      // Update active button styling
      modeButtons.forEach(function (btn) {
        btn.classList.remove('active');
      });
      this.classList.add('active');
    });
  });
});
