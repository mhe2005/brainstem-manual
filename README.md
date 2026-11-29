# BrainSTEM Manual

A static HTML/CSS/JavaScript lesson library for GitHub Pages.

## Files
- `index.html`: public searchable lesson library
- `admin.html`: local catalog editor (not a secure login)
- `lessons.json`: lesson metadata and categories
- `documents/`: downloadable Word lesson files
- `styles.css`, `app.js`, `admin.js`: site styling and behavior

## Preview locally
Because the pages load `lessons.json` with `fetch`, open the folder through a local web server rather than double-clicking `index.html`. For example, if Python is installed, run `python3 -m http.server 8000` from this folder and visit `http://localhost:8000`.

## Add a lesson
1. Open `admin.html` through the local web server.
2. Enter the title, description, category, optional subcategory, and document filename.
3. Copy the Word file into `documents/` using exactly the filename entered.
4. Click **Export lessons.json**.
5. Replace the repository's `lessons.json` and upload the new document into `documents/`.
6. Commit the changes to GitHub. GitHub Pages will publish the update.

## Important limitations
- This is a static website. The admin page does not have authentication and is not a private or secure editor if published online. Treat it as a local tool and do not publish sensitive information.
- The editor changes a catalog in your browser and exports a new JSON file; it cannot write directly into the GitHub repository.
- Multiple editors should coordinate changes and avoid overwriting each other's catalog exports.
- Public GitHub Pages makes the website and lesson documents public to anyone with the link.
