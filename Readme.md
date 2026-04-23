copy(Array.from(document.querySelectorAll('span.col-start-1.row-start-1.min-w-0.overflow-hidden')).map(s => s.innerText.trim()).join('\n'));

1. Go to vercel dashboard/projects page (loged in), copy the address bar URL (https://vercel.com/account-name/projects).
2. Open the extention's side panel and paste it in the baseurl input.
  - go to chrome extension in settings -> manage extension -> developer mode toggle it on-> load unpacked, and select the extention folder.
3. Type the list of projects in the textarea, or 
  - open inspect on the page click on the project name to goto the html tag of the project name. copy the class name and paste in the querySelectorAll string. ('span.col-start-1.row-start-1.min-w-0.overflow-hidden')
4. select "step-by-step" mode to step through the deletion process or "full-auto" mode to delete all projects at once.
5. click start.
6. wait for the process to complete. and enjoy!