Feature: Choose a command in the composer
  Background:
    Given Pi is ready to discuss an export plan
    When I open Pi Web UI

  Scenario: Discover and start a plan from the keyboard
    When I browse the slash commands and dismiss them
    Then my slash draft is still in the composer
    When I filter to Plan and choose it with Tab
    Then I can write the topic and remove the Plan label without losing text
    When I choose Plan on a small screen and send the topic
    Then I can read the export brief and its diagram outside my project

  Scenario: Run a workspace command without sending a prompt
    When I choose settings from the composer
    Then settings opens and the composer is clear

  Scenario: Plan around a quote
    When I send "/plan Offline export"
    And I attach the scope to a new plan
    Then the new plan has its own title and Pi receives the selected scope
