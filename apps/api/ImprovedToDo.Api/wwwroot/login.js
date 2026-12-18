// Pressing Enter in the password field signs in. A form does this itself, but
// not in every case: a browser's list of saved passwords can take the key.
// An external file, not an inline script, as the page's Content-Security-Policy
// forbids those.
(function () {
  var password = document.querySelector('input[type="password"]');
  if (!password || !password.form) return;

  var form = password.form;
  password.addEventListener("keydown", function (event) {
    // Not Enter to pick a letter in an input method, and not a held-down key.
    if (event.key !== "Enter" || event.isComposing || event.repeat) return;

    // Stops the browser's own submit as well, so that the form is sent once.
    event.preventDefault();
    form.requestSubmit();
  });
})();
